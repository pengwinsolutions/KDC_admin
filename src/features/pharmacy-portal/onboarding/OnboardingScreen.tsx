'use client'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { ArrowLeft, ArrowRight, BadgeCheck, Building2, CheckCircle2, Circle, ClipboardCheck, Crosshair, ExternalLink, FileText, Hourglass, KeyRound, Lock, MapPin, MessageSquareWarning, Phone, Plus, ReceiptText, RefreshCw, Save, Send, ShieldCheck, Sparkles, Store, Upload, UserRound } from 'lucide-react'
import { ErrorState, Panel, StatusBadge, type Tone } from '@/components/data/primitives'
import { AddressSearch, addressFill } from '@/components/forms/AddressSearch'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { date, dateTime } from '@/lib/format'
import { GSTIN, INDIAN_STATES } from '@/lib/india'
import { cn } from '@/lib/utils'
import { reverseGeocode, type FoundAddress } from '@/services/geo.service'
import { getCompliance, type ComplianceState } from '@/services/portal/compliance'
import { saveOnboarding, submitOnboarding, type ChecklistKey, type OnboardingField, type OnboardingProfile, type OnboardingView } from '@/services/portal/onboarding'
import { CITIES } from '@/services/reference.service'
import { confirmAction } from '@/store/overlay.store'
import { useSessionStore } from '@/store/session.store'
import { DocumentDialog, type DocumentIntent } from '../compliance/DocumentDialog'
import { geoAllowed } from '../settings/ServiceAreaTab'
import { Callout, FieldError, fieldErrors, todayIso, useCan } from '../settings/shared'
import { reloadOnboarding, setOnboardingView, useOnboarding } from './store'

/* ---------------------------------------------------------------- steps */

type StepKey = 'business' | 'pharmacist' | 'contact' | 'address' | 'invoices' | 'documents' | 'review'

interface Step {
  key: StepKey
  title: string
  description: string
  icon: React.ComponentType<{ className?: string }>
  fields: OnboardingField[]
  /** The server checklist items this step completes. */
  checks: ChecklistKey[]
}

const STEPS: Step[] = [
  { key: 'business', title: 'Business & licence', description: 'Your legal name, drug licence and GST registration, exactly as on the certificates.', icon: Building2, fields: ['name', 'legalName', 'licenceNo', 'dlValidUntil', 'gstin'], checks: ['business', 'licence', 'gst'] },
  { key: 'pharmacist', title: 'Pharmacist', description: 'The registered pharmacist in charge of the store, as named on your drug licence.', icon: UserRound, fields: ['pharmacistName', 'pharmacistRegNo'], checks: ['pharmacist'] },
  { key: 'contact', title: 'Contact', description: 'How KDC+, delivery agents and patients reach the store.', icon: Phone, fields: ['phone', 'email'], checks: ['contact'] },
  { key: 'address', title: 'Address & location', description: 'Where the store is, its pin on the map, and how far you deliver.', icon: MapPin, fields: ['addressLine', 'locality', 'city', 'pincode', 'state', 'lat', 'lng', 'coverageKm'], checks: ['address', 'location'] },
  { key: 'invoices', title: 'Invoices', description: 'How your medicine invoices are numbered.', icon: ReceiptText, fields: ['invoicePrefix'], checks: [] },
  { key: 'documents', title: 'Documents', description: 'Upload your drug licences and GST certificate for KDC+ to verify.', icon: ShieldCheck, fields: [], checks: ['documents'] },
  { key: 'review', title: 'Review & submit', description: 'Check everything, then send it to KDC+.', icon: ClipboardCheck, fields: [], checks: [] },
]

const LABEL: Record<OnboardingField, string> = {
  name: 'Store name',
  legalName: 'Legal name',
  licenceNo: 'Drug licence number',
  dlValidUntil: 'Licence valid until',
  gstin: 'GSTIN',
  pharmacistName: 'Pharmacist’s full name',
  pharmacistRegNo: 'Pharmacy Council registration no.',
  phone: 'Store mobile number',
  email: 'Store email',
  addressLine: 'Shop and street',
  locality: 'Area / locality',
  city: 'City',
  pincode: 'PIN code',
  state: 'State',
  lat: 'Latitude',
  lng: 'Longitude',
  coverageKm: 'Delivery radius (km)',
  invoicePrefix: 'Invoice prefix',
}

const stepOfField = (f: string) => STEPS.find((s) => s.fields.includes(f as OnboardingField))?.key ?? (f === 'documents' ? 'documents' : null)

/* ---------------------------------------------------------------- values */

type Values = Record<OnboardingField, string>
const FIELDS = Object.keys(LABEL) as OnboardingField[]

function fromProfile(p: OnboardingProfile): Values {
  return Object.fromEntries(FIELDS.map((k) => [k, p[k] === null || p[k] === undefined ? '' : String(p[k])])) as Values
}

const digits10 = (v: string) => v.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '')
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/** The browser's checks of what was typed (blank is fine while saving a draft; submitting checks completeness). */
function validate(v: Values, fields: OnboardingField[]): Partial<Record<OnboardingField, string>> {
  const e: Partial<Record<OnboardingField, string>> = {}
  const has = (k: OnboardingField) => v[k].trim() !== ''
  for (const k of fields) {
    const x = v[k].trim()
    if (k === 'name' && x.length < 2) e.name = 'Your store’s name, at least 2 characters.'
    if (!x) continue
    if (k === 'legalName' && x.length < 2) e.legalName = 'At least 2 characters.'
    if (k === 'licenceNo' && x.length < 5) e.licenceNo = 'Enter the full licence number.'
    if (k === 'dlValidUntil' && x < todayIso()) e.dlValidUntil = 'This licence has expired: enter the renewed licence’s date.'
    if (k === 'gstin' && !GSTIN.test(x.toUpperCase())) e.gstin = '15 capital letters and digits, starting with your 2-digit state code.'
    if (k === 'pharmacistName' && x.length < 2) e.pharmacistName = 'At least 2 characters.'
    if (k === 'pharmacistRegNo' && x.length < 3) e.pharmacistRegNo = 'Enter the full registration number.'
    if (k === 'phone' && !/^[6-9]\d{9}$/.test(digits10(x))) e.phone = 'A 10-digit Indian mobile number (landlines aren’t accepted).'
    if (k === 'email' && !EMAIL.test(x)) e.email = 'Enter a valid email address.'
    if (k === 'addressLine' && x.length < 5) e.addressLine = 'Shop or building number and street.'
    if (k === 'locality' && x.length < 2) e.locality = 'At least 2 characters.'
    if (k === 'pincode' && !/^[1-9]\d{5}$/.test(x)) e.pincode = '6 digits, not starting with 0.'
    if (k === 'coverageKm' && (!/^\d+$/.test(x) || Number(x) < 1 || Number(x) > 50)) e.coverageKm = 'Whole kilometres, 1–50.'
    if (k === 'invoicePrefix' && !/^[A-Z0-9]{2,5}$/.test(x.toUpperCase())) e.invoicePrefix = '2–5 capital letters or digits.'
  }
  if (fields.includes('lat') && (has('lat') || has('lng'))) {
    const a = Number(v.lat)
    const b = Number(v.lng)
    if (!has('lat') || !Number.isFinite(a) || a < -90 || a > 90) e.lat = has('lat') ? 'Latitude is between −90 and 90.' : 'Enter the latitude too.'
    else if (!has('lng') || !Number.isFinite(b) || b < -180 || b > 180) e.lng = has('lng') ? 'Longitude is between −180 and 180.' : 'Enter the longitude too.'
    else if (a < 6 || a > 37.5 || b < 68 || b > 97.5) e.lat = 'That point isn’t in India: check the numbers (latitude first).'
  }
  return e
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6

/** One step's fields for PUT (blank clears; numbers as numbers; codes in capitals). */
function payload(v: Values, fields: OnboardingField[]) {
  const out: Record<string, string | number | null> = {}
  for (const k of fields) {
    const x = v[k].trim()
    if (k === 'name') {
      if (x) out.name = x
      continue
    }
    if (!x) out[k] = null
    else if (k === 'lat' || k === 'lng') out[k] = round6(Number(x))
    else if (k === 'coverageKm') out[k] = Number(x)
    else if (k === 'gstin' || k === 'invoicePrefix') out[k] = x.toUpperCase().replace(/\s+/g, '')
    else if (k === 'phone') out[k] = digits10(x)
    else if (k === 'email') out[k] = x.toLowerCase()
    else out[k] = x
  }
  return out
}

/* ---------------------------------------------------------------- screen */

/** The portal's home until KDC+ approves the store: the onboarding wizard, or "under review". */
export function OnboardingScreen() {
  const { view, error } = useOnboarding()
  if (!view && error) return <ErrorState message={error} onRetry={() => void reloadOnboarding()} />
  if (!view)
    return (
      <div className="space-y-4" aria-busy>
        <Skeleton className="h-8 w-72" />
        <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
          <Skeleton className="h-80 w-full" />
          <Skeleton className="h-96 w-full" />
        </div>
        <span className="sr-only">Loading your onboarding…</span>
      </div>
    )
  if (view.status === 'in_review') return <UnderReview view={view} />
  return <Wizard key={view.submittedAt ?? 'draft'} view={view} />
}

/** An operational page while the store isn't approved yet. */
export function OnboardingLocked() {
  return (
    <div className="mx-auto mt-10 max-w-md rounded-card bg-white p-6 text-center shadow-tile">
      <span className="mx-auto grid size-12 place-items-center rounded-full bg-brand-50 text-brand-700"><Lock className="size-5" /></span>
      <h1 className="mt-3 font-display text-title-sm font-bold text-ink-900">Available once KDC+ approves your store</h1>
      <p className="mt-1 text-body-sm text-ink-500">Finish your onboarding and submit it. When KDC+ has checked your details and documents, orders, stock and billing open here.</p>
      <Button className="mt-4" asChild><Link href="/pharmacy-portal"><ClipboardCheck />Go to onboarding</Link></Button>
    </div>
  )
}

function useEditable(view: OnboardingView) {
  const can = useCan()
  return view.canEdit && can('settings.edit')
}

function Wizard({ view }: { view: OnboardingView }) {
  const editable = useEditable(view)
  const can = useCan()
  const [step, setStep] = useState<StepKey>(() => STEPS.find((s) => !stepDone(s, view))?.key ?? 'review')
  const [saved, setSaved] = useState<Values>(() => fromProfile(view.profile))
  const [values, setValues] = useState<Values>(saved)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<null | 'save' | 'submit'>(null)
  const current = STEPS.find((s) => s.key === step)!
  const index = STEPS.indexOf(current)
  const dirty = current.fields.some((k) => values[k] !== saved[k])
  const anyDirty = FIELDS.some((k) => values[k] !== saved[k])

  useEffect(() => {
    if (!anyDirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [anyDirty])

  const set = (k: OnboardingField, v: string) => {
    setValues((x) => ({ ...x, [k]: v }))
    setErrors((e) => ({ ...e, [k]: '' }))
  }
  const go = (to: StepKey) => {
    if (to === step) return
    if (dirty && !window.confirm('Discard the changes on this step?')) return
    if (dirty) setValues((x) => ({ ...x, ...Object.fromEntries(current.fields.map((k) => [k, saved[k]])) }))
    setStep(to)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const adopt = (v: OnboardingView) => {
    setOnboardingView(v)
    const fresh = fromProfile(v.profile)
    setSaved(fresh)
    setValues(fresh)
  }
  const locked = (e: unknown) => {
    if (e instanceof ApiError && (e.errorCode === 'ONBOARDING_LOCKED' || e.status === 409)) {
      toast.error('Your details were already sent to KDC+, so they can’t be changed now.')
      void reloadOnboarding()
      return true
    }
    return false
  }

  /** Saves this step (if changed); `next` then moves on. */
  async function save(next: boolean) {
    if (!editable || busy) return
    if (dirty) {
      const problems = validate(values, current.fields)
      setErrors((e) => ({ ...e, ...Object.fromEntries(current.fields.map((k) => [k, problems[k] ?? ''])) }))
      const first = current.fields.find((k) => problems[k])
      if (first) {
        document.getElementById(`ob-${first}`)?.focus()
        return
      }
      setBusy('save')
      try {
        adopt(await saveOnboarding(payload(values, current.fields)))
        toast.success(`${current.title} saved`)
      } catch (e) {
        setBusy(null)
        if (locked(e)) return
        const f = fieldErrors(e)
        setErrors((x) => ({ ...x, ...f }))
        if (!Object.keys(f).length) toast.error(errorText(e))
        else document.getElementById(`ob-${Object.keys(f)[0]}`)?.focus()
        return
      }
      setBusy(null)
    }
    if (next && index < STEPS.length - 1) {
      setStep(STEPS[index + 1].key)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const submit = () =>
    confirmAction({
      title: 'Send your store to KDC+ for review?',
      description: 'KDC+ checks your details and verifies your documents, usually within 1–2 working days. You can’t change them while they’re being reviewed; if anything needs fixing, KDC+ sends it back with a note.',
      confirmLabel: 'Submit for review',
      onConfirm: async () => {
        setBusy('submit')
        try {
          const v = await submitOnboarding()
          setOnboardingView(v)
          toast.success('Sent to KDC+ for review')
        } catch (e) {
          if (locked(e)) return
          const f = fieldErrors(e)
          if (Object.keys(f).length) {
            setErrors(f)
            const first = Object.keys(f).map(stepOfField).find(Boolean)
            toast.error('A few things are missing: they’re marked on the steps.')
            if (first) setStep(first)
          } else toast.error(errorText(e))
        } finally {
          setBusy(null)
        }
      },
    })

  const hasError = (s: Step) => s.fields.some((k) => errors[k]) || (s.key === 'documents' && Boolean(errors.documents))
  const doneCount = view.checklist.filter((c) => c.done).length
  const missing = view.checklist.filter((c) => !c.done)

  return (
    <>
      <WelcomeHero view={view} />
      {view.note ? (
        <Callout tone="warn" icon={MessageSquareWarning} className="mb-4" title="KDC+ asked for changes">
          <p className="whitespace-pre-line">{view.note}</p>
          <p className="mt-1">Fix what’s asked, then submit again from Review &amp; submit.</p>
        </Callout>
      ) : null}
      {!editable ? (
        <Callout tone="info" icon={Lock} className="mb-4">
          You can see your store’s onboarding. Only the owner, or staff who can edit store settings, can change and submit it.
        </Callout>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[250px_minmax(0,1fr)]">
        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <nav aria-label="Onboarding steps" className="rounded-card bg-white p-2 shadow-tile lg:p-3">
            <p className="hidden px-2 pt-1 pb-2 text-micro font-semibold tracking-[0.12em] text-ink-400 uppercase lg:block">Your setup</p>
            <ol className="scrollbar-thin flex gap-1 overflow-x-auto lg:flex-col lg:gap-0 lg:overflow-visible">
              {STEPS.map((s, i) => {
                const active = s.key === step
                const done = stepDone(s, view)
                const bad = hasError(s)
                const Icon = s.icon
                return (
                  <li key={s.key} className="relative shrink-0">
                    {i < STEPS.length - 1 ? <span aria-hidden className={cn('absolute top-[42px] bottom-[-6px] left-[25px] hidden w-0.5 rounded-full lg:block', done ? 'bg-vital-200' : 'bg-ink-100')} /> : null}
                    <button
                      type="button"
                      onClick={() => go(s.key)}
                      aria-current={active ? 'step' : undefined}
                      className={cn('relative flex w-full items-center gap-3 rounded-[13px] px-2.5 py-2 text-left transition-all', active ? 'bg-[linear-gradient(90deg,var(--color-brand-50),white)] ring-1 ring-brand-100' : 'hover:bg-ink-50/80')}
                    >
                      <span className={cn('grid size-8 shrink-0 place-items-center rounded-full transition-colors', bad ? 'bg-critical-100 text-critical-700' : done ? 'bg-vital-600 text-white' : active ? 'bg-brand-600 text-white shadow-[0_0_0_4px_var(--color-brand-100)]' : 'bg-white text-ink-400 ring-1 ring-ink-200')}>
                        {bad ? <span className="text-caption font-bold">!</span> : done ? <CheckCircle2 className="size-4" /> : <Icon className="size-4" />}
                      </span>
                      <span className="min-w-0">
                        <span className={cn('block text-body-sm whitespace-nowrap', active ? 'font-semibold text-brand-800' : done ? 'font-medium text-ink-800' : 'text-ink-600')}>{s.title}</span>
                        <span className={cn('hidden text-micro lg:block', bad ? 'text-critical-600' : done ? 'text-vital-700' : active ? 'text-brand-600' : 'text-ink-400')}>
                          {bad ? 'Needs attention' : done ? 'Done' : active ? 'In progress' : s.key === 'invoices' ? 'Optional' : `Step ${i + 1}`}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
          </nav>
          <div className="hidden rounded-card bg-white p-4 shadow-tile lg:block">
            <Progress view={view} />
          </div>
          <CommissionCard view={view} className="hidden lg:block" />
        </aside>

        <div className="min-w-0 space-y-4">
          <Panel title={<StepTitle step={current} index={index} />} description={current.description}>
            {step === 'business' ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <TextField k="name" values={values} set={set} errors={errors} disabled={!editable || busy !== null} required maxLength={120} placeholder="e.g. Sri Sai Medicals" hint="The name patients see in the KDC+ app." />
                <TextField k="legalName" values={values} set={set} errors={errors} disabled={!editable || busy !== null} required maxLength={160} placeholder="e.g. Sri Sai Medical & General Stores" hint="Exactly as “Legal name of business” on your GST certificate. It is printed on your invoices." />
                <TextField k="licenceNo" values={values} set={set} errors={errors} disabled={!editable || busy !== null} required maxLength={40} placeholder="e.g. TS/HYD/2023/20B-12345" hint="On your Form 20B / 21B retail drug licence, issued by the State Drugs Control Department." />
                <TextField k="dlValidUntil" values={values} set={set} errors={errors} disabled={!editable || busy !== null} required type="date" min={todayIso()} className="tnum" hint="The “valid up to” date on the licence. KDC+ reminds you before it expires." />
                <TextField k="gstin" values={values} set={set} errors={errors} disabled={!editable || busy !== null} required maxLength={15} placeholder="36ABCDE1234F1Z5" className="tnum uppercase placeholder:normal-case" transform={(x) => x.toUpperCase().replace(/[^A-Z0-9]/g, '')} hint="15 characters, on your GST registration certificate (Form REG-06). It starts with your state code (36 for Telangana)." />
              </div>
            ) : step === 'pharmacist' ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <TextField k="pharmacistName" values={values} set={set} errors={errors} disabled={!editable || busy !== null} required maxLength={120} hint="The registered pharmacist named on your drug licence." />
                <TextField k="pharmacistRegNo" values={values} set={set} errors={errors} disabled={!editable || busy !== null} required maxLength={40} placeholder="e.g. TSPC/2019/12345" hint="From their State Pharmacy Council registration certificate." />
                <p className="text-caption text-ink-400 sm:col-span-2">More pharmacists? Add them in Staff with the designation Pharmacist, then upload their registrations on the Compliance page.</p>
              </div>
            ) : step === 'contact' ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <TextField k="phone" values={values} set={set} errors={errors} disabled={!editable || busy !== null} required type="tel" placeholder="98765 43210" className="tnum" hint="A mobile KDC+ and delivery agents can call. Patients see it on their order." />
                <TextField k="email" values={values} set={set} errors={errors} disabled={!editable || busy !== null} required type="email" inputMode="email" maxLength={191} placeholder="store@example.in" hint="Order alerts and licence reminders go here." />
              </div>
            ) : step === 'address' ? (
              <AddressStep values={values} set={set} errors={errors} disabled={!editable || busy !== null} />
            ) : step === 'invoices' ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <TextField k="invoicePrefix" values={values} set={set} errors={errors} disabled={!editable || busy !== null} maxLength={5} placeholder="e.g. SSM" className="tnum uppercase placeholder:normal-case" transform={(x) => x.toUpperCase().replace(/[^A-Z0-9]/g, '')} hint="2–5 letters or digits, printed before every invoice number. Choose it carefully: it identifies your store’s invoices." />
                <div className="self-start rounded-tile bg-ink-50/70 px-4 py-3 text-body-sm text-ink-600">
                  <p className="text-caption text-ink-400">Your invoices will be numbered</p>
                  <p className="tnum mt-0.5 font-mono font-semibold text-ink-800">{values.invoicePrefix.trim() || 'PREFIX'}/2627/00001</p>
                  <p className="mt-1 text-caption text-ink-400">Prefix / financial year / running number. Left blank, KDC+ makes one from your store’s code.</p>
                </div>
              </div>
            ) : step === 'documents' ? (
              <DocumentsStep view={view} canUpload={can('compliance.edit') && view.canEdit} error={errors.documents} />
            ) : (
              <ReviewStep view={view} onEdit={go} />
            )}
          </Panel>

          {step === 'review' ? (
            <div className="flex flex-wrap items-center gap-3 rounded-card bg-white px-5 py-4 shadow-tile">
              <div className="min-w-0 flex-1 text-body-sm">
                {view.canSubmit ? (
                  <p className="flex items-center gap-2 font-medium text-vital-700"><CheckCircle2 className="size-4" />Everything’s in. Submit when you’re ready.</p>
                ) : (
                  <p className="text-ink-500">Complete these first: {missing.map((m) => m.label).join(', ') || 'the steps above'}.</p>
                )}
              </div>
              <Button variant="secondary" onClick={() => go('documents')}><ArrowLeft />Back</Button>
              {editable ? (
                <Button onClick={submit} disabled={!view.canSubmit || busy !== null} title={!view.canSubmit ? 'Complete the checklist first' : undefined}>
                  <Send />
                  {busy === 'submit' ? 'Submitting…' : view.note ? 'Submit again' : 'Submit for review'}
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-2 rounded-card bg-white/95 px-5 py-3 shadow-[0_-1px_0_var(--color-ink-100),0_-8px_24px_rgba(15,23,42,.06)] backdrop-blur">
              <span className="mr-auto text-caption text-ink-400">
                {dirty ? 'Unsaved changes' : `Step ${index + 1} of ${STEPS.length} · ${doneCount} of ${view.checklist.length} checklist items done`}
              </span>
              {index > 0 ? <Button variant="ghost" onClick={() => go(STEPS[index - 1].key)} disabled={busy !== null}><ArrowLeft />Back</Button> : null}
              {editable && current.fields.length ? (
                <Button variant="secondary" onClick={() => void save(false)} disabled={!dirty || busy !== null}><Save />{busy === 'save' ? 'Saving…' : 'Save'}</Button>
              ) : null}
              <Button onClick={() => (editable && current.fields.length ? void save(true) : go(STEPS[index + 1].key))} disabled={busy !== null}>
                {editable && dirty ? 'Save & continue' : 'Continue'}
                <ArrowRight />
              </Button>
            </div>
          )}

          <div className="space-y-4 lg:hidden">
            <div className="rounded-card bg-white p-4 shadow-tile"><Progress view={view} /></div>
            <CommissionCard view={view} />
          </div>
        </div>
      </div>
    </>
  )
}

function StepTitle({ step, index }: { step: Step; index: number }) {
  const Icon = step.icon
  return (
    <span className="flex items-center gap-2.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-brand-50 text-brand-700 ring-1 ring-brand-100"><Icon className="size-4" /></span>
      <span className="leading-tight">
        <span className="block text-micro font-semibold tracking-[0.1em] text-brand-600 uppercase">Step {index + 1} of {STEPS.length}</span>
        <span className="block">{step.title}</span>
      </span>
    </span>
  )
}

/** The wizard's welcome: who's signed in, the store, and how far along the setup is. */
function WelcomeHero({ view }: { view: OnboardingView }) {
  const name = useSessionStore((s) => s.session?.name)
  const first = name?.trim().split(/\s+/)[0]
  const done = view.checklist.filter((c) => c.done).length
  const total = view.checklist.length || 1
  const pct = Math.round((done / total) * 100)
  const store = view.profile.name || 'your store'
  const complete = view.checklist.length > 0 && done === view.checklist.length
  const milestones: { t: string; icon: React.ComponentType<{ className?: string }>; state: 'done' | 'now' | 'next' }[] = [
    { t: 'Account secured', icon: KeyRound, state: 'done' },
    { t: `Store details · ${done}/${view.checklist.length}`, icon: Store, state: complete ? 'done' : 'now' },
    { t: 'KDC+ review', icon: ShieldCheck, state: complete ? 'now' : 'next' },
    { t: 'Live on KDC+', icon: Sparkles, state: 'next' },
  ]
  return (
    <section className="hero-gradient relative mb-5 overflow-hidden rounded-[22px] px-6 py-6 text-white shadow-card sm:px-8">
      <div aria-hidden className="pointer-events-none absolute -top-16 -right-10 size-64 rounded-full bg-white/10 blur-2xl" />
      <div className="relative flex flex-wrap items-center gap-6">
        <div className="min-w-0 flex-1 basis-[420px]">
          <p className="text-caption font-semibold tracking-[0.14em] text-white/70 uppercase">{view.note ? 'Changes requested' : `Welcome${first ? `, ${first}` : ''}`}</p>
          <h1 className="mt-1 font-display text-title-lg text-white">Let’s get {store} live on KDC+</h1>
          <p className="mt-1.5 max-w-xl text-body-sm text-white/75">Fill in each step and save as you go. When everything’s in, submit it: KDC+ verifies your details and documents, usually within 1–2 working days.</p>
          <ol className="mt-5 flex flex-wrap gap-2">
            {milestones.map((m) => (
              <li key={m.t} className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-caption font-medium ring-1', m.state === 'done' ? 'bg-white text-brand-800 ring-white' : m.state === 'now' ? 'bg-white/15 text-white ring-white/40' : 'text-white/60 ring-white/20')}>
                {m.state === 'done' ? <CheckCircle2 className="size-3.5 text-vital-600" /> : <m.icon className="size-3.5" />}
                {m.t}
              </li>
            ))}
          </ol>
        </div>
        <div className="flex items-center gap-4 rounded-[18px] bg-white/10 px-5 py-4 ring-1 ring-white/20 backdrop-blur">
          <Ring pct={pct} />
          <div className="leading-tight">
            <p className="text-caption text-white/70">Setup complete</p>
            <p className="tnum font-display text-title-md text-white">{done} of {view.checklist.length}</p>
            <p className="text-micro text-white/60">{view.canSubmit ? 'Ready to submit' : `${view.checklist.length - done} left to finish`}</p>
          </div>
        </div>
      </div>
    </section>
  )
}

function Ring({ pct }: { pct: number }) {
  const r = 26
  const c = 2 * Math.PI * r
  return (
    <span className="relative grid size-16 shrink-0 place-items-center" role="img" aria-label={`${pct}% complete`}>
      <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r={r} fill="none" stroke="rgba(255,255,255,.2)" strokeWidth="6" />
        <circle cx="32" cy="32" r={r} fill="none" stroke="white" strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} className="transition-[stroke-dashoffset] duration-700" />
      </svg>
      <span className="tnum text-body-sm font-bold text-white">{pct}%</span>
    </span>
  )
}

function stepDone(s: Step, view: OnboardingView) {
  if (s.key === 'review') return false
  if (s.key === 'invoices') return Boolean(view.profile.invoicePrefix)
  if (!view.checklist.length) return s.fields.every((k) => view.profile[k] !== null && view.profile[k] !== '')
  return s.checks.every((k) => view.checklist.find((c) => c.key === k)?.done)
}

/* ---------------------------------------------------------------- fields */

type FieldProps = { k: OnboardingField; values: Values; set: (k: OnboardingField, v: string) => void; errors: Record<string, string>; disabled?: boolean; required?: boolean; hint?: string; transform?: (v: string) => string; span?: boolean } & Omit<React.ComponentProps<'input'>, 'value' | 'onChange'>

function TextField({ k, values, set, errors, disabled, required, hint, transform, span, className, ...rest }: FieldProps) {
  const id = `ob-${k}`
  const err = errors[k]
  return (
    <div className={cn(span && 'sm:col-span-2')}>
      <Label htmlFor={id}>
        {LABEL[k]}
        {required ? <span className="text-critical-600"> *</span> : null}
      </Label>
      <Input id={id} value={values[k]} onChange={(e) => set(k, transform ? transform(e.target.value) : e.target.value)} disabled={disabled} aria-invalid={Boolean(err)} aria-describedby={`${id}-help`} className={className} {...rest} />
      {err ? <FieldError id={`${id}-help`}>{err}</FieldError> : hint ? <p id={`${id}-help`} className="mt-1 text-caption text-ink-400">{hint}</p> : null}
    </div>
  )
}

function SelectField({ k, values, set, errors, disabled, required, hint, options, placeholder }: { k: OnboardingField; values: Values; set: (k: OnboardingField, v: string) => void; errors: Record<string, string>; disabled?: boolean; required?: boolean; hint?: string; options: string[]; placeholder: string }) {
  const id = `ob-${k}`
  const all = values[k] && !options.includes(values[k]) ? [values[k], ...options] : options
  return (
    <div>
      <Label htmlFor={id}>
        {LABEL[k]}
        {required ? <span className="text-critical-600"> *</span> : null}
      </Label>
      <Select id={id} value={values[k]} onValueChange={(x) => set(k, x)} options={all.map((o) => ({ value: o, label: o }))} placeholder={placeholder} ariaLabel={LABEL[k]} invalid={Boolean(errors[k])} disabled={disabled} />
      {errors[k] ? <FieldError>{errors[k]}</FieldError> : hint ? <p className="mt-1 text-caption text-ink-400">{hint}</p> : null}
    </div>
  )
}

function AddressStep({ values, set, errors, disabled }: { values: Values; set: (k: OnboardingField, v: string) => void; errors: Record<string, string>; disabled: boolean }) {
  const [locating, setLocating] = useState(false)
  const [canLocate] = useState(geoAllowed)
  const cities = useMemo(() => CITIES.map((c) => c.city as string), [])
  const a = Number(values.lat)
  const b = Number(values.lng)
  const pinned = values.lat.trim() !== '' && values.lng.trim() !== '' && Number.isFinite(a) && Number.isFinite(b)
  const props = { values, set, errors, disabled }

  const locate = () => {
    if (!geoAllowed()) return toast.error('Location sharing is turned off here. Paste the coordinates from a maps app instead.')
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (p) => {
        set('lat', String(round6(p.coords.latitude)))
        set('lng', String(round6(p.coords.longitude)))
        setLocating(false)
        toast.success(`Location found (within about ${Math.round(p.coords.accuracy)} m). Check it on the map, then save.`)
        // Fill the address fields still empty from the spot (Google Maps; silently skipped when it isn't set up).
        reverseGeocode(p.coords.latitude, p.coords.longitude).then((a) => fill(a, true), () => undefined)
      },
      (e) => {
        setLocating(false)
        toast.error(e.code === e.PERMISSION_DENIED ? 'Location access was blocked. Allow it for this site, or enter the coordinates.' : 'Couldn’t get your location. Enter the coordinates instead.')
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    )
  }
  const fill = (a: FoundAddress, onlyEmpty = false) => {
    for (const [k, x] of Object.entries(addressFill(a, values, cities, onlyEmpty))) set(k as OnboardingField, x)
  }
  /** "17.4326, 78.4071" pasted into either box (copied from a maps app). */
  const pastePair = (e: React.ClipboardEvent) => {
    const m = /(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)/.exec(e.clipboardData.getData('text'))
    if (!m) return
    e.preventDefault()
    set('lat', m[1])
    set('lng', m[2])
  }
  const coord = (x: string) => x.replace(/[^0-9.\-]/g, '')

  return (
    <div className="space-y-5">
      {disabled ? null : (
        <AddressSearch
          id="ob-address-search"
          city={values.city}
          label="Find your store on Google Maps"
          onPick={(a) => {
            fill(a)
            set('lat', a.lat.toFixed(6))
            set('lng', a.lng.toFixed(6))
          }}
        />
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField k="addressLine" {...props} required span maxLength={200} placeholder="e.g. Shop 4, Lakshmi Towers, Road No. 36" hint="As on your drug licence. It is printed on your invoices." />
        <TextField k="locality" {...props} required maxLength={120} placeholder="e.g. Jubilee Hills" />
        <SelectField k="city" {...props} required options={cities} placeholder="Choose the city" hint="KDC+ assigns you orders from this city." />
        <TextField k="pincode" {...props} required inputMode="numeric" maxLength={6} placeholder="500033" className="tnum" transform={(x) => x.replace(/\D/g, '')} />
        <SelectField k="state" {...props} required options={[...INDIAN_STATES]} placeholder="Choose the state" hint="Decides CGST + SGST or IGST on your invoices." />
      </div>
      <div className="rounded-tile ring-1 ring-ink-100">
        <div className="flex flex-wrap items-center gap-3 border-b border-ink-50 px-4 py-3">
          <span className={cn('grid size-10 shrink-0 place-items-center rounded-full', pinned ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-400')}><MapPin className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-body-sm font-semibold text-ink-800">Store pin on the map<span className="text-critical-600"> *</span></p>
            <p className="tnum truncate text-caption text-ink-500">{pinned ? `${a.toFixed(5)}° N, ${b.toFixed(5)}° E` : 'Where KDC+ delivery agents come to pick up orders.'}</p>
          </div>
          {canLocate && !disabled ? <Button type="button" variant="secondary" size="sm" onClick={locate} disabled={locating}><Crosshair />{locating ? 'Locating…' : 'Use my location'}</Button> : null}
          {pinned ? <Button variant="ghost" size="sm" asChild><a href={`https://www.openstreetmap.org/?mlat=${a}&mlon=${b}#map=17/${a}/${b}`} target="_blank" rel="noreferrer"><ExternalLink />Check on map</a></Button> : null}
        </div>
        <div className="grid grid-cols-1 gap-4 px-4 py-3 sm:grid-cols-3">
          <TextField k="lat" {...props} required inputMode="decimal" maxLength={11} placeholder="17.432600" className="tnum" transform={coord} onPaste={pastePair} />
          <TextField k="lng" {...props} required inputMode="decimal" maxLength={12} placeholder="78.407100" className="tnum" transform={coord} onPaste={pastePair} />
          <TextField k="coverageKm" {...props} required type="number" min={1} max={50} inputMode="numeric" className="tnum" placeholder="5" hint="How far you deliver, 1–50 km." />
          <p className="text-caption text-ink-400 sm:col-span-3">{canLocate ? 'Use your location while you’re at the store, or paste' : 'Paste'} the coordinates (“17.4326, 78.4071”): in Google Maps, long-press your store’s spot and copy the numbers.</p>
        </div>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- documents */

const DOC_STATE: Record<ComplianceState, { label: string; tone: Tone }> = {
  missing: { label: 'Not uploaded', tone: 'neutral' },
  pending: { label: 'Waiting for KDC+', tone: 'pending' },
  rejected: { label: 'Rejected', tone: 'danger' },
  verified: { label: 'Verified', tone: 'success' },
  expiring: { label: 'Expiring soon', tone: 'pending' },
  expired: { label: 'Expired', tone: 'danger' },
}

function DocumentsStep({ view, canUpload, error }: { view: OnboardingView; canUpload: boolean; error?: string }) {
  const [intent, setIntent] = useState<DocumentIntent | null>(null)
  // The store's pharmacists, for a pharmacist registration uploaded from here.
  const compliance = useResource(getCompliance, 'onboarding-docs', { keepOnError: true })
  return (
    <div className="space-y-4">
      {error ? <Callout tone="danger">{error}</Callout> : null}
      <p className="text-body-sm text-ink-600">Clear scans or photos (PDF, JPG or PNG) of the original certificates. KDC+ checks each number and date against what you entered.</p>
      {!view.documents.length ? (
        <p className="rounded-tile bg-ink-50/70 px-4 py-6 text-center text-body-sm text-ink-400">No documents are listed yet. Try again in a moment.</p>
      ) : (
        <ul className="divide-y divide-ink-50 rounded-tile ring-1 ring-ink-100">
          {view.documents.map((r) => {
            const d = r.document
            const st = DOC_STATE[r.state] ?? DOC_STATE.missing
            const again = r.state === 'rejected' || r.state === 'expired'
            return (
              <li key={r.type} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <span className={cn('grid size-10 shrink-0 place-items-center rounded-tile', r.state === 'verified' ? 'bg-vital-50 text-vital-600' : r.state === 'missing' ? 'bg-ink-50 text-ink-400' : again ? 'bg-critical-50 text-critical-600' : 'bg-caution-50 text-caution-600')}>
                  {r.state === 'verified' ? <BadgeCheck className="size-5" /> : <FileText className="size-5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-body-sm font-semibold text-ink-800">{r.label}<span className="text-critical-600"> *</span></p>
                  <p className="tnum truncate text-caption text-ink-400">{d ? [d.number, d.validUntil ? `valid until ${date(d.validUntil)}` : null].filter(Boolean).join(' · ') || 'Uploaded' : 'Not uploaded yet'}</p>
                  {r.state === 'rejected' && d?.review?.note ? <p className="mt-0.5 text-caption text-critical-700">KDC+: {d.review.note}</p> : null}
                </div>
                <StatusBadge label={st.label} tone={st.tone} />
                {canUpload && !d?.replacedBy ? (
                  <Button size="sm" variant={r.state === 'missing' || again ? 'primary' : 'ghost'} onClick={() => setIntent(d && r.state !== 'missing' ? { mode: 'replace', document: d } : { mode: 'upload', type: r.type })}>
                    {r.state === 'missing' ? <Upload /> : <RefreshCw />}
                    {r.state === 'missing' ? 'Upload' : again ? 'Upload again' : 'Replace'}
                  </Button>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {canUpload ? <Button variant="secondary" size="sm" onClick={() => setIntent({ mode: 'upload' })}><Plus />Upload another document</Button> : null}
        <span className="text-caption text-ink-400">Optional: FSSAI licence, trade licence, pharmacist registrations. All your documents are on the <Link href="/pharmacy-portal/compliance" className="text-brand-700 hover:underline">Compliance</Link> page.</span>
      </div>
      {!canUpload ? <p className="text-caption text-ink-400">Uploading needs the Compliance edit permission.</p> : null}
      <DocumentDialog intent={intent} pharmacists={compliance.data?.pharmacists ?? []} onClose={() => setIntent(null)} onDone={() => { setIntent(null); compliance.reload(); void reloadOnboarding() }} />
    </div>
  )
}

/* ---------------------------------------------------------------- review and summary */

function ReviewStep({ view, onEdit }: { view: OnboardingView; onEdit: (s: StepKey) => void }) {
  return (
    <div className="space-y-5">
      <Progress view={view} />
      <ProfileSummary view={view} onEdit={onEdit} />
    </div>
  )
}

const SUMMARY: { step: StepKey; rows: [string, (p: OnboardingProfile) => string | null][] }[] = [
  { step: 'business', rows: [['Store name', (p) => p.name], ['Legal name', (p) => p.legalName], ['Drug licence', (p) => (p.licenceNo ? `${p.licenceNo}${p.dlValidUntil ? ` · valid until ${date(p.dlValidUntil)}` : ''}` : null)], ['GSTIN', (p) => p.gstin]] },
  { step: 'pharmacist', rows: [['Pharmacist', (p) => p.pharmacistName], ['Registration no.', (p) => p.pharmacistRegNo]] },
  { step: 'contact', rows: [['Mobile', (p) => (p.phone ? `+91 ${p.phone}` : null)], ['Email', (p) => p.email]] },
  { step: 'address', rows: [['Address', (p) => [p.addressLine, p.locality, p.city, p.pincode].filter(Boolean).join(', ') || null], ['State', (p) => p.state], ['Map pin', (p) => (p.lat !== null && p.lng !== null ? `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` : null)], ['Delivery radius', (p) => (p.coverageKm ? `${p.coverageKm} km` : null)]] },
  { step: 'invoices', rows: [['Invoice prefix', (p) => p.invoicePrefix]] },
]

function ProfileSummary({ view, onEdit }: { view: OnboardingView; onEdit?: (s: StepKey) => void }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {SUMMARY.map((sec) => {
        const step = STEPS.find((s) => s.key === sec.step)!
        return (
          <section key={sec.step} className="rounded-tile ring-1 ring-ink-100">
            <header className="flex items-center gap-2 border-b border-ink-50 px-4 py-2">
              <step.icon className="size-4 text-ink-400" />
              <h3 className="flex-1 text-body-sm font-semibold text-ink-800">{step.title}</h3>
              {onEdit ? <Button variant="ghost" size="sm" onClick={() => onEdit(sec.step)}>Edit</Button> : null}
            </header>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 px-4 py-2.5 text-body-sm">
              {sec.rows.map(([label, get]) => {
                const v = get(view.profile)
                return (
                  <div key={label} className="contents">
                    <dt className="text-ink-400">{label}</dt>
                    <dd className={cn('min-w-0 break-words', v ? 'text-ink-800' : 'text-ink-300 italic')}>{v || 'Not entered'}</dd>
                  </div>
                )
              })}
            </dl>
          </section>
        )
      })}
      <section className="rounded-tile ring-1 ring-ink-100">
        <header className="flex items-center gap-2 border-b border-ink-50 px-4 py-2">
          <ShieldCheck className="size-4 text-ink-400" />
          <h3 className="flex-1 text-body-sm font-semibold text-ink-800">Documents</h3>
          {onEdit ? <Button variant="ghost" size="sm" onClick={() => onEdit('documents')}>Edit</Button> : null}
        </header>
        <ul className="space-y-1.5 px-4 py-2.5">
          {view.documents.map((r) => (
            <li key={r.type} className="flex items-center justify-between gap-2 text-body-sm">
              <span className="min-w-0 truncate text-ink-700">{r.label}</span>
              <StatusBadge label={(DOC_STATE[r.state] ?? DOC_STATE.missing).label} tone={(DOC_STATE[r.state] ?? DOC_STATE.missing).tone} />
            </li>
          ))}
          {!view.documents.length ? <li className="text-caption text-ink-400">None listed.</li> : null}
        </ul>
      </section>
    </div>
  )
}

function Progress({ view }: { view: OnboardingView }) {
  const done = view.checklist.filter((c) => c.done).length
  const total = view.checklist.length || 1
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-caption">
        <span className="font-semibold text-ink-700">Checklist</span>
        <span className="tnum text-ink-500">{done} of {view.checklist.length}</span>
      </div>
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-ink-50" role="progressbar" aria-valuemin={0} aria-valuemax={view.checklist.length} aria-valuenow={done} aria-label="Onboarding checklist">
        <div className={cn('h-full rounded-full transition-all', done === view.checklist.length ? 'bg-vital-600' : 'bg-brand-600')} style={{ width: `${(done / total) * 100}%` }} />
      </div>
      <ul className="space-y-1.5 text-body-sm">
        {view.checklist.map((c) => (
          <li key={c.key} className={cn('flex items-start gap-2', c.done ? 'text-ink-700' : 'text-ink-400')}>
            {c.done ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-vital-600" aria-label="Done" /> : <Circle className="mt-0.5 size-4 shrink-0" aria-label="To do" />}
            {c.label}
          </li>
        ))}
      </ul>
    </div>
  )
}

function CommissionCard({ view, className }: { view: OnboardingView; className?: string }) {
  return (
    <div className={cn('relative overflow-hidden rounded-card bg-[linear-gradient(140deg,var(--color-gold-50),white_60%)] p-4 shadow-tile ring-1 ring-gold-200/60', className)}>
      <p className="text-micro font-semibold tracking-[0.12em] text-gold-700 uppercase">KDC+ commission</p>
      <p className="tnum mt-0.5 font-display text-title-sm font-bold text-ink-900">{view.commissionPct === null ? 'Platform default' : `${view.commissionPct}%`}</p>
      <p className="mt-1 text-caption text-ink-400">On the medicine value of delivered orders. Set by KDC+ in your partner agreement; ask your KDC+ contact to discuss it.</p>
    </div>
  )
}

/** Submitted: KDC+ is reviewing. Everything is read-only until it approves or sends it back. */
function UnderReview({ view }: { view: OnboardingView }) {
  const [checking, setChecking] = useState(false)
  const check = async () => {
    setChecking(true)
    await reloadOnboarding()
    setChecking(false)
  }
  return (
    <>
      <section className="hero-gradient relative mb-4 overflow-hidden rounded-[22px] px-6 py-6 text-white shadow-card sm:px-8">
        <div aria-hidden className="pointer-events-none absolute -top-16 -right-10 size-64 rounded-full bg-white/10 blur-2xl" />
        <div className="relative flex flex-wrap items-center gap-5">
          <span className="relative grid size-14 shrink-0 place-items-center rounded-full bg-white/15 ring-1 ring-white/30">
            <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-white/10 [animation-duration:2.5s]" />
            <Hourglass className="size-6" />
          </span>
          <div className="min-w-0 flex-1 basis-[360px]">
            <p className="text-caption font-semibold tracking-[0.14em] text-white/70 uppercase">Under review</p>
            <h1 className="mt-1 font-display text-title-lg text-white">{view.profile.name || 'Your store'} is with KDC+</h1>
            <p className="mt-1 max-w-xl text-body-sm text-white/75">Submitted {dateTime(view.submittedAt)}. KDC+ checks your details and verifies each document, usually within 1–2 working days. You’ll get an email when it’s approved: nothing to do for now.</p>
          </div>
          <Button variant="secondary" className="bg-white text-brand-800 hover:bg-white/90" onClick={() => void check()} disabled={checking}><RefreshCw className={cn(checking && 'animate-spin')} />{checking ? 'Checking…' : 'Check status'}</Button>
        </div>
      </section>
      <ol className="mb-4 grid gap-3 sm:grid-cols-3">
        {[
          { t: 'Details submitted', d: dateTime(view.submittedAt), done: true },
          { t: 'KDC+ verifies documents', d: `${view.documents.filter((x) => x.state === 'verified').length} of ${view.documents.length} verified`, done: view.documents.length > 0 && view.documents.every((x) => x.state === 'verified') },
          { t: 'Store goes live', d: 'Orders, stock and billing open here', done: false },
        ].map((s, i) => (
          <li key={s.t} className={cn('flex items-start gap-3 rounded-card bg-white px-4 py-3.5 shadow-tile', i === 1 && !s.done && 'ring-1 ring-brand-100')}>
            <span className={cn('grid size-8 shrink-0 place-items-center rounded-full text-micro font-bold', s.done ? 'bg-vital-600 text-white' : i === 1 ? 'bg-brand-600 text-white shadow-[0_0_0_4px_var(--color-brand-100)]' : 'bg-white text-ink-400 ring-1 ring-ink-200')}>{s.done ? <CheckCircle2 className="size-4" /> : i + 1}</span>
            <div className="min-w-0">
              <p className="text-body-sm font-semibold text-ink-800">{s.t}</p>
              <p className="text-caption text-ink-400">{s.d}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <Panel title="What you submitted" description="Read-only while KDC+ reviews it. If something needs fixing, KDC+ sends it back with a note.">
          <ProfileSummary view={view} />
        </Panel>
        <CommissionCard view={view} className="lg:self-start" />
      </div>
    </>
  )
}
