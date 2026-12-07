'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowLeft, Info, Lock, Save, Smartphone, UserRound } from 'lucide-react'
import { ErrorState, PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { date } from '@/lib/format'
import { cn } from '@/lib/utils'
import { changePatientMobile, createPatient, getPatient, updatePatient, type PatientInput } from '@/services/patients.service'
import { CITIES } from '@/services/reference.service'
import { can } from '@/store/session.store'
import type { PatientDetail } from '@/types'
import { isoDay } from './shared'

const KEYS = ['name', 'mobile', 'email', 'dob', 'gender', 'blood', 'city'] as const
type Key = (typeof KEYS)[number]
type Values = Record<Key, string>

const BLOOD = ['A+', 'A−', 'B+', 'B−', 'O+', 'O−', 'AB+', 'AB−']

function fromPatient(p: PatientDetail | null): Values {
  return {
    name: p?.name ?? '',
    mobile: p?.mobile ?? '',
    email: p?.email ?? '',
    dob: p?.dob ?? '',
    gender: p?.gender ?? '',
    blood: p?.blood ?? '',
    city: p?.city ?? '',
  }
}

const digits = (s: string) => s.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '')

/**
 * What the browser can check; the server stays the authority. When editing, date of birth and gender are
 * required only if the patient already had them (someone who never finished onboarding may have neither).
 */
function validate(v: Values, initial: Values, editing: boolean): Partial<Record<Key, string>> {
  const e: Partial<Record<Key, string>> = {}
  if (v.name.trim().length < 2) e.name = 'At least 2 characters.'
  else if (!/^[\p{L} .'-]+$/u.test(v.name.trim())) e.name = 'Letters, spaces, . \' and - only.'
  if (v.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) e.email = 'Enter a valid email, or leave it empty.'
  if (v.city && v.city.trim().length < 2) e.city = 'At least 2 characters.'
  if (!/^[6-9]\d{9}$/.test(digits(v.mobile))) e.mobile = 'A 10-digit Indian mobile number.'
  if (!v.dob) {
    if (!editing || initial.dob) e.dob = 'Date of birth is required.'
  } else if (v.dob > isoDay() || v.dob < `${Number(isoDay().slice(0, 4)) - 120}-01-01`) e.dob = 'Not in the future, and within 120 years.'
  if (!v.gender && (!editing || initial.gender || v.dob)) e.gender = 'Choose one.'
  return e
}

/** Server field names → this form's (the server calls the blood group `bloodGroup`). Conflicts land on mobile or email. */
function serverErrors(e: unknown): Partial<Record<Key, string>> {
  if (!(e instanceof ApiError)) return {}
  const out: Partial<Record<Key, string>> = {}
  for (const [k, m] of Object.entries(e.fields)) {
    const key = (k === 'bloodGroup' ? 'blood' : k) as Key
    if (m?.[0] && (KEYS as readonly string[]).includes(key)) out[key] = m[0]
  }
  if (e.status === 409 && !Object.keys(out).length) out[/email/i.test(e.message) && !/mobile/i.test(e.message) ? 'email' : 'mobile'] = e.message
  return out
}

function PatientForm({ patient }: { patient: PatientDetail | null }) {
  const router = useRouter()
  const editing = Boolean(patient)
  const readOnly = !can('patients.edit')
  const initial = useMemo(() => fromPatient(patient), [patient])
  const [v, setV] = useState<Values>(initial)
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({})
  // The mobile is the patient's sign-in: a new one needs a reason for the audit log, and signs them out everywhere.
  const [mobileReason, setMobileReason] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [general, setGeneral] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const dirty = !saved && KEYS.some((k) => v[k] !== initial[k])
  const back = patient ? `/patients/${encodeURIComponent(patient.id)}` : '/patients'
  const locked = () => readOnly || busy
  const mobileChanged = editing && digits(v.mobile) !== digits(initial.mobile)

  // Leaving with unsaved changes asks first (tab close / reload; in-app links ask in leave()).
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const set = (k: Key, value: string) => {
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
    const problems = validate(v, initial, editing)
    setErrors(problems)
    const reasonProblem = mobileChanged && mobileReason.trim().length < 5 ? 'Write a short reason (at least 5 characters).' : null
    setReasonError(reasonProblem)
    if (reasonProblem && !Object.keys(problems).length) {
      setGeneral('Say why the mobile number is changing.')
      document.getElementById('patient-mobile-reason')?.focus()
      return
    }
    if (Object.keys(problems).length) {
      setGeneral(`Fix the ${Object.keys(problems).length === 1 ? 'highlighted field' : `${Object.keys(problems).length} highlighted fields`}.`)
      document.getElementById(`patient-${Object.keys(problems)[0]}`)?.focus()
      return
    }
    setBusy(true)
    try {
      const input: PatientInput = { name: v.name.trim(), mobile: digits(v.mobile), email: v.email.trim(), dob: v.dob || undefined, age: 0, gender: v.gender as PatientInput['gender'], blood: v.blood, city: v.city }
      // The new number first: it's the step most likely to be refused (already used), and nothing else is saved if it is.
      if (patient && mobileChanged) await changePatientMobile(patient.id, input.mobile, mobileReason)
      const result = patient ? await updatePatient(patient.id, input) : await createPatient(input)
      setSaved(true)
      toast.success(
        patient
          ? mobileChanged
            ? `${result.name} updated. They now sign in with ${input.mobile} and were signed out on their other devices.`
            : `${result.name} updated`
          : `${result.name} registered. They sign in with their mobile number.`,
      )
      router.push(`/patients/${encodeURIComponent(result.id)}`)
    } catch (e) {
      const fields = serverErrors(e)
      setErrors(fields)
      setGeneral(Object.keys(fields).length ? 'The server found problems: see the highlighted fields.' : errorText(e))
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const hintFor = (hint?: string) => hint
  const field = (k: Key, label: string, props: React.ComponentProps<'input'> & { required?: boolean; hint?: string; span?: boolean } = {}) => {
    const { required, hint, span, className, onChange, ...rest } = props
    const id = `patient-${k}`
    const err = errors[k]
    const h = hintFor(hint)
    return (
      <div className={cn(span && 'sm:col-span-2')}>
        <Label htmlFor={id}>
          {label}
          {required && !locked() ? <span className="text-critical-600"> *</span> : null}
        </Label>
        <Input id={id} value={v[k]} onChange={onChange ?? ((e) => set(k, e.target.value))} disabled={locked()} aria-invalid={Boolean(err)} aria-describedby={err ? `${id}-err` : h ? `${id}-hint` : undefined} className={className} {...rest} />
        {err ? <p id={`${id}-err`} className="mt-1 text-caption text-critical-700">{err}</p> : h ? <p id={`${id}-hint`} className="mt-1 text-caption text-ink-400">{h}</p> : null}
      </div>
    )
  }
  const select = (k: Key, label: string, options: { value: string; label: string }[], o: { required?: boolean; hint?: string; placeholder?: string } = {}) => {
    const h = hintFor(o.hint)
    return (
      <div>
        <Label htmlFor={`patient-${k}`}>
          {label}
          {o.required && !locked() ? <span className="text-critical-600"> *</span> : null}
        </Label>
        <Select id={`patient-${k}`} value={v[k]} onValueChange={(x) => set(k, x)} options={options} placeholder={o.placeholder ?? 'Choose'} ariaLabel={label} invalid={Boolean(errors[k])} disabled={locked()} />
        {errors[k] ? <p className="mt-1 text-caption text-critical-700">{errors[k]}</p> : h ? <p className="mt-1 text-caption text-ink-400">{h}</p> : null}
      </div>
    )
  }

  const cities: string[] = CITIES.map((c) => c.city)
  const cityOptions = [{ value: '', label: 'Not set' }, ...(v.city && !cities.includes(v.city) ? [v.city, ...cities] : cities).map((c) => ({ value: c, label: c }))]

  return (
    <form onSubmit={submit} noValidate>
      <Link href={back} onClick={leave} className="mb-2 inline-flex items-center gap-1 text-body-sm text-ink-500 hover:text-ink-800">
        <ArrowLeft className="size-4" />
        {patient ? patient.name : 'All patients'}
      </Link>
      <PageHeader
        title={patient ? `Edit ${patient.name}` : 'Add patient'}
        description={patient ? `${patient.code ?? patient.id} · registered ${date(patient.registeredAt)}. Changes are recorded in the audit log.` : 'For someone who books by phone or at the clinic. They sign in to the app with this mobile number and give consent at first sign-in.'}
      />
      {readOnly ? (
        <p className="mb-4 flex items-center gap-2 rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600">
          <Lock className="size-4" />
          You can view this patient. Editing needs the Patients edit permission.
        </p>
      ) : null}
      {general ? <p role="alert" className="mb-4 rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">{general}</p> : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <Panel title="Identity" description={editing ? 'Name is printed on prescriptions and invoices.' : 'As on a government ID.'}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {field('name', 'Full name', { required: true, maxLength: 120, autoComplete: 'off', placeholder: 'e.g. Lakshmi Devi', span: true })}
              {field('dob', 'Date of birth', { required: !editing || Boolean(initial.dob), type: 'date', max: isoDay(), className: 'tnum', hint: editing && !initial.dob ? 'Not on their profile yet: add it with the gender to complete it.' : undefined })}
              {select('gender', 'Gender', [{ value: 'Male', label: 'Male' }, { value: 'Female', label: 'Female' }, { value: 'Other', label: 'Other' }], { required: !editing || Boolean(initial.gender) })}
              {select('blood', 'Blood group', [{ value: '', label: 'Not known' }, ...BLOOD.map((b) => ({ value: b, label: b }))], { placeholder: 'Not known' })}
            </div>
          </Panel>

          <Panel title="Contact" description={editing ? 'The mobile number is how they sign in. Changing the email asks them to verify it again.' : 'The mobile number is how they sign in.'}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {field('mobile', 'Mobile', { required: true, type: 'tel', inputMode: 'tel', maxLength: 14, placeholder: '98765 43210', className: 'tnum', hint: editing ? 'Their sign-in number. Confirm a new one with the patient first, e.g. on a call.' : 'Indian mobile, 10 digits.' })}
              {field('email', 'Email', { type: 'email', inputMode: 'email', maxLength: 191, placeholder: 'Optional', autoComplete: 'off' })}
              {select('city', 'City', cityOptions, { placeholder: 'Not set' })}
            </div>
            {mobileChanged ? (
              <div className="mt-3 rounded-chip border border-caution-200 bg-caution-50 p-3">
                <p className="text-body-sm font-medium text-ink-800">Changing the sign-in number</p>
                <p className="mt-0.5 text-caption text-ink-600">
                  From {initial.mobile || 'none'} to {digits(v.mobile)}. They’ll sign in with the new number and be signed out on every device, so whoever has the old phone loses access. Their records, bookings and orders stay with the account.
                </p>
                <Label htmlFor="patient-mobile-reason" className="mt-2 block">
                  Reason for the change <span className="text-critical-600"> *</span>
                </Label>
                <Input
                  id="patient-mobile-reason"
                  value={mobileReason}
                  onChange={(e) => {
                    setMobileReason(e.target.value)
                    setReasonError(null)
                  }}
                  maxLength={300}
                  placeholder="e.g. Lost their SIM; identity confirmed on a call"
                  aria-invalid={Boolean(reasonError)}
                  disabled={readOnly || busy}
                />
                {reasonError ? <p className="mt-1 text-caption text-critical-700">{reasonError}</p> : <p className="mt-1 text-caption text-ink-400">Kept in the patient’s activity log.</p>}
              </div>
            ) : null}
          </Panel>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          {editing ? (
            <Panel title="What you can change here">
              <ul className="space-y-2 text-body-sm text-ink-600">
                <li className="flex gap-2"><UserRound className="mt-0.5 size-4 shrink-0 text-brand-600" />Name, date of birth, gender, blood group, email and city.</li>
                <li className="flex gap-2"><Smartphone className="mt-0.5 size-4 shrink-0 text-brand-600" />The mobile number they sign in with (asks for a reason and signs them out on other devices).</li>
                <li className="flex gap-2"><Info className="mt-0.5 size-4 shrink-0 text-ink-400" />Family and medical details: on the patient’s page.</li>
              </ul>
            </Panel>
          ) : (
            <Panel title="After you add the patient">
              <ol className="list-decimal space-y-1.5 pl-4 text-body-sm text-ink-600">
                <li>They sign in with an SMS code sent to this mobile.</li>
                <li>They agree to KDC+ storing their health information.</li>
                <li>They add family members, allergies and conditions in the app.</li>
              </ol>
            </Panel>
          )}
          <p className="flex gap-2 rounded-chip bg-ink-50 px-3 py-2 text-caption text-ink-500">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            Every change is recorded in the patient’s activity log with your name.
          </p>
        </aside>
      </div>

      {!readOnly ? (
        <div className="sticky bottom-0 z-20 mt-4 rounded-card bg-white/95 shadow-[0_-1px_0_var(--color-ink-100),0_-8px_24px_rgba(15,23,42,.06)] backdrop-blur">
          <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3">
            <span className="mr-auto text-caption text-ink-400">{dirty ? 'Unsaved changes' : editing ? 'No changes' : ''}</span>
            <Button variant="secondary" onClick={() => { if (leave()) router.push(back) }} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy || (editing && !dirty)}>
              <Save />
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Add patient'}
            </Button>
          </div>
        </div>
      ) : null}
    </form>
  )
}

export function NewPatientScreen() {
  return <PatientForm patient={null} />
}

export function EditPatientScreen({ id }: { id: string }) {
  const fetcher = useCallback(() => getPatient(id), [id])
  const res = useResource(fetcher, id)
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!res.data)
    return (
      <div className="space-y-4" aria-busy>
        <Skeleton className="h-8 w-64" />
        {[0, 1].map((i) => <Skeleton key={i} className="h-40 w-full" />)}
      </div>
    )
  return <PatientForm key={res.data.id} patient={res.data} />
}
