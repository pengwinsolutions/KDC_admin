'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowLeft, Building2, CheckCircle2, Circle, Lock, MapPin, Save } from 'lucide-react'
import { ErrorState, PageHeader, Panel } from '@/components/data/primitives'
import { AddressSearch, addressFill } from '@/components/forms/AddressSearch'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { GSTIN_INVALID, GSTIN_STRICT, INDIAN_STATES } from '@/lib/india'
import { cn } from '@/lib/utils'
import { createPharmacy, getPharmacy, updatePharmacy, type PartnerPharmacy, type PharmacyInput } from '@/services/pharmacy.service'
import { CITIES } from '@/services/reference.service'
import { isOnboardingStatus } from './partner/OnboardingReview'
import { can, managesPharmacies } from '@/store/session.store'
import type { Pharmacy } from '@/types'

const KEYS = ['name', 'legalName', 'gstin', 'licence', 'dlValidUntil', 'invoicePrefix', 'pharmacistName', 'pharmacistRegNo', 'phone', 'email', 'lat', 'lng', 'addressLine', 'locality', 'city', 'pincode', 'state', 'coverageKm', 'commissionPct', 'nearExpiryDays', 'minShelfLifeDays', 'defaultReorderLevel', 'status'] as const
type Key = (typeof KEYS)[number]
type Values = Record<Key, string>

const DEFAULTS: Partial<Values> = { coverageKm: '5', commissionPct: '8', nearExpiryDays: '90', minShelfLifeDays: '30', defaultReorderLevel: '10', status: 'active' }

/** Only who manages pharmacies changes these (the server refuses anyone else). */
const TERMS: readonly Key[] = ['status', 'commissionPct', 'name', 'legalName', 'addressLine', 'locality', 'city', 'pincode', 'gstin', 'state', 'invoicePrefix', 'licence', 'dlValidUntil', 'pharmacistName', 'pharmacistRegNo']

function fromPartner(p: Pharmacy | null): Values {
  const v = Object.fromEntries(KEYS.map((k) => [k, DEFAULTS[k] ?? ''])) as Values
  if (!p) return v
  for (const k of KEYS) {
    const x = (p as unknown as Record<string, unknown>)[k]
    if (x !== undefined && x !== null) v[k] = String(x)
  }
  // On the platform default: blank (an explicit 0 % shows as 0).
  if ((p as PartnerPharmacy).commissionDefault) v.commissionPct = ''
  // Not entered yet by an onboarding pharmacy (the server has none): blank, not 0.
  if (isOnboardingStatus(p.status) && !p.coverageKm) v.coverageKm = ''
  return v
}

const lat = (v: Values) => v.lat.trim()
const lng = (v: Values) => v.lng.trim()

const intIn = (v: string, lo: number, hi: number) => /^\d+$/.test(v.trim()) && Number(v) >= lo && Number(v) <= hi

/** What the browser can check; the server stays the authority. */
function validate(v: Values): Partial<Record<Key, string>> {
  const e: Partial<Record<Key, string>> = {}
  // A pharmacy still onboarding enters these itself: KDC+ may correct them, but needn't fill them in.
  const optional = (k: Key) => isOnboardingStatus(v.status) && !v[k].trim()
  if (v.name.trim().length < 2) e.name = 'At least 2 characters.'
  if (!optional('gstin') && !GSTIN_STRICT.test(v.gstin.trim().toUpperCase())) e.gstin = GSTIN_INVALID
  if (!optional('licence') && v.licence.trim().length < 5) e.licence = 'The drug licence number is required.'
  // The server takes a mobile only (no landlines).
  if (!optional('phone') && !/^(?:91|0)?[6-9]\d{9}$/.test(v.phone.replace(/\D/g, ''))) e.phone = 'A 10-digit mobile number (landlines aren’t accepted).'
  if (v.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) e.email = 'Enter a valid email.'
  // Map position: both or neither, up to 6 decimals.
  const lat = v.lat.trim()
  const lng = v.lng.trim()
  if (lat || lng) {
    if (!/^-?\d{1,2}(\.\d{1,6})?$/.test(lat) || Math.abs(Number(lat)) > 90) e.lat = lat ? '−90 to 90, up to 6 decimals.' : 'Enter the latitude too.'
    if (!/^-?\d{1,3}(\.\d{1,6})?$/.test(lng) || Math.abs(Number(lng)) > 180) e.lng = lng ? '−180 to 180, up to 6 decimals.' : 'Enter the longitude too.'
  }
  // A live store needs its pin: orders go to the store nearest the patient, within its radius.
  else if (v.status === 'active') e.lat = 'Pin the store on the map: patients near it are sent to it.'
  if (!optional('city') && !v.city) e.city = 'Choose the city.'
  if (!optional('locality') && v.locality.trim().length < 2) e.locality = 'Required.'
  if (v.pincode.trim() && !/^[1-9]\d{5}$/.test(v.pincode.trim())) e.pincode = '6 digits.'
  if (v.invoicePrefix.trim() && !/^[A-Za-z0-9]{2,5}$/.test(v.invoicePrefix.trim())) e.invoicePrefix = '2–5 letters or digits.'
  if (!optional('coverageKm') && !intIn(v.coverageKm, 1, 50)) e.coverageKm = '1–50 km.'
  if (v.commissionPct.trim() && (!/^\d+(\.\d{1,2})?$/.test(v.commissionPct.trim()) || Number(v.commissionPct) > 40)) e.commissionPct = '0–40 %, or blank for the platform default.'
  if (!intIn(v.nearExpiryDays, 30, 365)) e.nearExpiryDays = '30–365 days.'
  if (!intIn(v.minShelfLifeDays, 0, 365)) e.minShelfLifeDays = '0–365 days.'
  if (!intIn(v.defaultReorderLevel, 0, 100000)) e.defaultReorderLevel = 'Whole packs, up to 1,00,000.'
  return e
}

/** Server field names → this form's (the server calls the drug licence `licenceNo`). */
function serverErrors(e: unknown): Partial<Record<Key, string>> {
  if (!(e instanceof ApiError)) return {}
  const out: Partial<Record<Key, string>> = {}
  for (const [k, m] of Object.entries(e.fields)) {
    const key = (k === 'licenceNo' ? 'licence' : k) as Key
    if (m?.[0] && (KEYS as readonly string[]).includes(key)) out[key] = m[0]
  }
  return out
}

/** Everything an invoice from this pharmacy needs to be a valid tax invoice. */
const READINESS: { label: string; done: (v: Values) => boolean }[] = [
  { label: 'Legal name', done: (v) => v.legalName.trim().length >= 2 },
  { label: 'GSTIN', done: (v) => GSTIN_STRICT.test(v.gstin.trim().toUpperCase()) },
  { label: 'Drug licence and validity', done: (v) => v.licence.trim().length >= 5 && Boolean(v.dlValidUntil) },
  { label: 'Registered pharmacist', done: (v) => Boolean(v.pharmacistName.trim() && v.pharmacistRegNo.trim()) },
  { label: 'Full address with PIN code', done: (v) => v.addressLine.trim().length >= 5 && /^[1-9]\d{5}$/.test(v.pincode.trim()) },
  { label: 'State (decides CGST + SGST or IGST)', done: (v) => Boolean(v.state) },
]

function PartnerForm({ partner }: { partner: Pharmacy | null }) {
  const router = useRouter()
  const editing = Boolean(partner)
  const manages = managesPharmacies()
  const readOnly = !can('pharmacy.edit') || (!partner && !manages)
  const locked = (k: Key) => !manages && TERMS.includes(k)
  const initial = useMemo(() => fromPartner(partner), [partner])
  const [v, setV] = useState<Values>(initial)
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({})
  const [general, setGeneral] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const dirty = !saved && KEYS.some((k) => v[k] !== initial[k])
  const back = '/pharmacy?tab=partners'

  // Leaving with unsaved changes asks first (tab close / reload; in-app links ask in leave()).
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const set = (k: Key, value: string) => {
    if (locked(k)) return
    setV((x) => ({ ...x, [k]: value }))
    setErrors((e) => ({ ...e, [k]: undefined }))
    setGeneral(null)
  }
  const leave = (e?: React.MouseEvent) => {
    if (dirty && !window.confirm('Discard your unsaved changes?')) {
      e?.preventDefault()
      return false
    }
    return true
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    if (busy || readOnly) return
    const problems = validate(v)
    setErrors(problems)
    if (Object.keys(problems).length) {
      setGeneral(`Fix the ${Object.keys(problems).length === 1 ? 'highlighted field' : `${Object.keys(problems).length} highlighted fields`}.`)
      document.getElementById(`partner-${Object.keys(problems)[0]}`)?.focus()
      return
    }
    setBusy(true)
    try {
      // Onboarding partners go live by approval (the review panel), never from this form.
      const { status, ...rest } = v
      // An onboarding pharmacy's blank required fields aren't sent (it fills them in itself).
      const blanks = isOnboardingStatus(status) ? (['city', 'locality', 'licence', 'gstin', 'phone', 'coverageKm'] as const).filter((k) => !rest[k].trim()) : []
      for (const k of blanks) delete (rest as Partial<Values>)[k]
      const input = { ...rest, ...(isOnboardingStatus(status) ? {} : { status }), email: v.email.trim() || null, lat: v.lat.trim() ? Number(v.lat) : null, lng: v.lng.trim() ? Number(v.lng) : null, coverageKm: v.coverageKm.trim() ? Number(v.coverageKm) : undefined, commissionPct: v.commissionPct.trim() ? Number(v.commissionPct) : null, nearExpiryDays: Number(v.nearExpiryDays), minShelfLifeDays: Number(v.minShelfLifeDays), defaultReorderLevel: Number(v.defaultReorderLevel), dlValidUntil: v.dlValidUntil || null } as unknown as PharmacyInput
      const result = partner ? await updatePharmacy(partner.id, input) : await createPharmacy(input)
      setSaved(true)
      toast.success(partner ? `${result.name} updated` : `${result.name} added as ${result.id}`)
      // A new partner opens on its Documents tab, to upload the drug licences and GST certificate next.
      router.push(`${back}&open=${encodeURIComponent(result.id)}${partner ? '' : '&ptab=compliance&new=1'}`)
    } catch (e) {
      const fields = serverErrors(e)
      setErrors(fields)
      setGeneral(Object.keys(fields).length ? 'The server found problems: see the highlighted fields.' : errorText(e))
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const field = (k: Key, label: string, props: React.ComponentProps<'input'> & { required?: boolean; hint?: string; span?: boolean } = {}) => {
    const { required, hint, span, className, onChange, ...rest } = props
    const id = `partner-${k}`
    const err = errors[k]
    return (
      <div className={cn(span && 'sm:col-span-2 lg:col-span-3')}>
        <Label htmlFor={id}>{label}{required ? <span className="text-critical-600"> *</span> : null}</Label>
        <Input id={id} value={v[k]} onChange={onChange ?? ((e) => set(k, e.target.value))} disabled={readOnly || busy || locked(k)} aria-invalid={Boolean(err)} aria-describedby={err ? `${id}-err` : hint ? `${id}-hint` : undefined} className={className} {...rest} />
        {err ? <p id={`${id}-err`} className="mt-1 text-caption text-critical-700">{err}</p> : hint ? <p id={`${id}-hint`} className="mt-1 text-caption text-ink-400">{hint}</p> : null}
      </div>
    )
  }
  const select = (k: Key, label: string, options: { value: string; label: string }[], opts: { required?: boolean; hint?: string; placeholder?: string } = {}) => (
    <div>
      <Label htmlFor={`partner-${k}`}>{label}{opts.required ? <span className="text-critical-600"> *</span> : null}</Label>
      <Select id={`partner-${k}`} value={v[k]} onValueChange={(x) => set(k, x)} options={options} placeholder={opts.placeholder ?? 'Choose'} ariaLabel={label} invalid={Boolean(errors[k])} disabled={readOnly || busy || locked(k)} />
      {errors[k] ? <p className="mt-1 text-caption text-critical-700">{errors[k]}</p> : opts.hint ? <p className="mt-1 text-caption text-ink-400">{opts.hint}</p> : null}
    </div>
  )

  const ready = READINESS.filter((r) => r.done(v)).length
  const cities: string[] = CITIES.map((c) => c.city)
  const cityOptions = (v.city && !cities.includes(v.city) ? [v.city, ...cities] : cities).map((c) => ({ value: c, label: c }))

  return (
    <form onSubmit={submit} noValidate >
      <Link href={back} onClick={leave} className="mb-2 inline-flex items-center gap-1 text-body-sm text-ink-500 hover:text-ink-800">
        <ArrowLeft className="size-4" />Partner pharmacies
      </Link>
      <PageHeader
        title={partner ? `Edit ${partner.name}` : 'Add pharmacy partner'}
        description={partner ? `${partner.id} · seller details, delivery area and stock rules.` : 'The partner is the seller on its medicine invoices. Enter its legal and licence details as registered.'}
      />
      {readOnly ? (
        <p className="mb-4 flex items-center gap-2 rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600"><Lock className="size-4" />{partner ? 'You can view this partner. Editing needs the Pharmacy edit permission.' : 'Only a Pharmacy Admin adds a live pharmacy. Use Onboard pharmacy instead.'}</p>
      ) : !manages ? (
        <p className="mb-4 flex items-center gap-2 rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600"><Lock className="size-4" />Name, address, status, licence, tax, pharmacist and commission details are locked: ask a Pharmacy Admin to change them.</p>
      ) : null}
      {general ? <p role="alert" className="mb-4 rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">{general}</p> : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <Panel title="Store" description="How the pharmacy appears to patients and staff.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {field('name', 'Store name', { required: true, maxLength: 120, placeholder: 'e.g. Apollo Pharmacy, Jubilee Hills' })}
              {field('phone', 'Phone', { required: true, type: 'tel', inputMode: 'tel', maxLength: 14, placeholder: '98765 43210', className: 'tnum' })}
              {field('email', 'Email', { type: 'email', inputMode: 'email', maxLength: 191, placeholder: 'store@example.in', hint: 'Store notices and compliance reminders. Not a login: after saving, use Create login on the Details tab.' })}
              {isOnboardingStatus(v.status) ? (
                <div>
                  <Label>Status</Label>
                  <p className="flex h-9 items-center text-body-sm text-ink-600">{v.status === 'in_review' ? 'In review: approve it from the partner’s sheet' : 'Onboarding: the pharmacy is filling in its details'}</p>
                </div>
              ) : (
                select('status', 'Status', [{ value: 'active', label: 'Active: receives orders' }, { value: 'inactive', label: 'Inactive: no new orders' }], { required: true })
              )}
            </div>
          </Panel>

          <Panel title="Seller of record" description="Printed on every medicine invoice this pharmacy issues.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {field('legalName', 'Legal name', { maxLength: 160, placeholder: 'As on the GST registration', span: true })}
              {field('gstin', 'GSTIN', { required: true, maxLength: 15, className: 'tnum uppercase placeholder:normal-case', placeholder: '36ABCDE1234F1Z5', onChange: (e) => set('gstin', e.target.value.toUpperCase().replace(/\s+/g, '')) })}
              {field('licence', 'Drug licence no.', { required: true, maxLength: 40, placeholder: 'TS/DL/20B-12345' })}
              {field('dlValidUntil', 'Licence valid until', { type: 'date', className: 'tnum' })}
              {field('pharmacistName', 'Registered pharmacist', { maxLength: 120 })}
              {field('pharmacistRegNo', 'Pharmacist reg. no.', { maxLength: 40 })}
              {field('invoicePrefix', 'Invoice prefix', { maxLength: 5, className: 'tnum uppercase placeholder:normal-case', placeholder: 'e.g. PJH01', hint: editing ? 'Invoices are numbered PREFIX/2627/00001.' : 'Made from the partner ID when empty.', onChange: (e) => set('invoicePrefix', e.target.value.toUpperCase()) })}
            </div>
          </Panel>

          <Panel title="Address and delivery area">
            {readOnly || !manages ? null : (
              <AddressSearch
                id="partner-address-search"
                city={v.city}
                label="Find the store on Google Maps"
                disabled={busy}
                className="mb-3"
                onPick={(a) => {
                  for (const [k, x] of Object.entries(addressFill(a, v, cities))) set(k as Key, x)
                  set('lat', a.lat.toFixed(6))
                  set('lng', a.lng.toFixed(6))
                }}
              />
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {field('addressLine', 'Address', { maxLength: 200, placeholder: 'Shop no., building, street', span: true })}
              {select('city', 'City', cityOptions, { required: true, placeholder: 'Choose the city' })}
              {field('locality', 'Locality', { required: true, maxLength: 120 })}
              {field('pincode', 'PIN code', { inputMode: 'numeric', maxLength: 6, className: 'tnum', placeholder: '500033' })}
              {select('state', 'State', INDIAN_STATES.map((s) => ({ value: s, label: s })), { placeholder: 'Choose the state', hint: 'Same state as the patient: CGST + SGST; otherwise IGST.' })}
              {field('coverageKm', 'Delivery radius (km)', { required: true, type: 'number', min: 1, max: 50, inputMode: 'numeric', className: 'tnum' })}
              {field('lat', 'Latitude', { required: v.status === 'active', inputMode: 'decimal', maxLength: 11, className: 'tnum', placeholder: '17.432600', hint: 'Store’s map pin: patients within the delivery radius are sent here.' })}
              {field('lng', 'Longitude', { required: v.status === 'active', inputMode: 'decimal', maxLength: 12, className: 'tnum', placeholder: '78.407100', hint: lat(v) && lng(v) ? undefined : 'Both, or leave both empty.' })}
              {lat(v) && lng(v) && !errors.lat && !errors.lng ? <p className="self-end pb-2 text-caption"><a href={`https://www.google.com/maps?q=${v.lat.trim()},${v.lng.trim()}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-700 hover:underline"><MapPin className="size-3.5" />Check on the map</a></p> : null}
            </div>
          </Panel>

          <Panel title="Commercial terms and stock rules">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {field('commissionPct', 'KDC+ commission (%)', { type: 'number', min: 0, max: 40, step: 0.5, inputMode: 'decimal', className: 'tnum', placeholder: 'Platform default', hint: 'On the medicine value of delivered orders. Blank uses the platform default.' })}
              {field('nearExpiryDays', 'Near-expiry warning (days)', { required: true, type: 'number', min: 30, max: 365, className: 'tnum', hint: 'Batches expiring within this are flagged.' })}
              {field('minShelfLifeDays', 'Min. shelf life to sell (days)', { required: true, type: 'number', min: 0, max: 365, className: 'tnum', hint: 'Shorter-dated batches aren’t sold.' })}
              {field('defaultReorderLevel', 'Default reorder level (packs)', { required: true, type: 'number', min: 0, max: 100000, className: 'tnum', hint: 'Used when a medicine has no level of its own.' })}
            </div>
          </Panel>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          <Panel title="Invoice readiness" description={`${ready} of ${READINESS.length} complete`}>
            <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-ink-50" aria-hidden>
              <div className={cn('h-full rounded-full transition-all', ready === READINESS.length ? 'bg-vital-600' : 'bg-brand-600')} style={{ width: `${(ready / READINESS.length) * 100}%` }} />
            </div>
            <ul className="space-y-2 text-body-sm">
              {READINESS.map((r) => {
                const done = r.done(v)
                return (
                  <li key={r.label} className={cn('flex items-start gap-2', done ? 'text-ink-700' : 'text-ink-400')}>
                    {done ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-vital-600" aria-label="Done" /> : <Circle className="mt-0.5 size-4 shrink-0" aria-label="Missing" />}
                    {r.label}
                  </li>
                )
              })}
            </ul>
            <p className="mt-3 text-caption text-ink-400">You can save without these, but invoices from this partner aren’t valid tax invoices until they’re filled in.</p>
          </Panel>
          {!editing ? (
            <Panel title="After you add the partner">
              <ol className="list-decimal space-y-1.5 pl-4 text-body-sm text-ink-600">
                <li>Invite the owner to the KDC+ Partner portal (a single-use link, valid 72 hours); they invite their own staff.</li>
                <li>They receive stock into their inventory.</li>
                <li>Assign medicine orders; stock is reserved earliest-expiry first.</li>
              </ol>
            </Panel>
          ) : null}
        </aside>
      </div>

      {!readOnly ? (
        <div className="sticky bottom-0 z-20 mt-4 rounded-card bg-white/95 shadow-[0_-1px_0_var(--color-ink-100),0_-8px_24px_rgba(15,23,42,.06)] backdrop-blur">
          <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3">
            <span className="mr-auto text-caption text-ink-400">{dirty ? 'Unsaved changes' : editing ? 'No changes' : ''}</span>
            <Button variant="secondary" onClick={() => { if (leave()) router.push(back) }} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy || (editing && !dirty)}><Save />{busy ? 'Saving…' : editing ? 'Save changes' : 'Add partner'}</Button>
          </div>
        </div>
      ) : null}
    </form>
  )
}

export function NewPartnerScreen() {
  return <PartnerForm partner={null} />
}

export function EditPartnerScreen({ code }: { code: string }) {
  const fetcher = useCallback(() => getPharmacy(code), [code])
  const res = useResource(fetcher, code)
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!res.data)
    return (
      <div className="space-y-4" aria-busy>
        <Skeleton className="h-8 w-64" />
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-40 w-full" />)}
        <span className="sr-only"><Building2 />Loading partner…</span>
      </div>
    )
  return <PartnerForm key={res.data.id} partner={res.data} />
}
