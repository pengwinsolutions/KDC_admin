'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowLeft, Info, Lock, Save, Send, Smartphone } from 'lucide-react'
import { ErrorState, PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { LIVE } from '@/lib/api/config'
import { ApiError, errorText } from '@/lib/api/errors'
import { date } from '@/lib/format'
import { cn } from '@/lib/utils'
import { getDoctor, listSpecialtyOptions, updateDoctor, type DoctorUpdate } from '@/services/doctors.service'
import { CITIES, SPECIALTIES } from '@/services/reference.service'
import { inviteDoctor, listCouncilOptions } from '@/services/verification.service'
import { can } from '@/store/session.store'
import type { ConsultMode, DoctorDetail } from '@/types'
import { MODE_LABEL } from './shared'

/** Audio consultations are retired: legacy audio fees stay on the record but aren't edited here. */
const MODES: ConsultMode[] = ['video', 'clinic']
const digits = (s: string) => s.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '')
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const REG_NO = /^[A-Za-z]{2,6}\/[A-Za-z]{2,6}\/\d{3,8}$|^[A-Za-z0-9/-]{5,20}$/

type Errors = Record<string, string | undefined>

function useLeaveGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  return (e?: React.MouseEvent) => {
    if (dirty && !window.confirm('Discard your unsaved changes?')) {
      e?.preventDefault()
      return false
    }
    return true
  }
}

function serverErrors(e: unknown, map: Record<string, string> = {}): Errors {
  if (!(e instanceof ApiError)) return {}
  const out: Errors = {}
  for (const [k, m] of Object.entries(e.fields)) if (m?.[0]) out[map[k] ?? k.replace(/^fees\./, '')] = m[0]
  if (e.status === 409 && !Object.keys(out).length) out[/email/i.test(e.message) && !/mobile/i.test(e.message) ? 'email' : 'mobile'] = e.message
  return out
}

function Field({ id, label, error, hint, required, locked, span, children }: { id: string; label: string; error?: string; hint?: string; required?: boolean; locked?: boolean; span?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn(span && 'sm:col-span-2')}>
      <Label htmlFor={id}>
        {label}
        {required && !locked ? <span className="text-critical-600"> *</span> : null}
        {locked ? <Lock className="ml-1 inline size-3 text-ink-300" aria-label="Read-only" /> : null}
      </Label>
      {children}
      {error ? <p id={`${id}-err`} className="mt-1 text-caption text-critical-700">{error}</p> : hint ? <p id={`${id}-hint`} className="mt-1 text-caption text-ink-400">{hint}</p> : null}
    </div>
  )
}

function SaveBar({ dirty, busy, label, onCancel, disabled }: { dirty: boolean; busy: boolean; label: string; onCancel: () => void; disabled?: boolean }) {
  return (
    <div className="sticky bottom-0 z-20 mt-4 rounded-card bg-white/95 shadow-[0_-1px_0_var(--color-ink-100),0_-8px_24px_rgba(15,23,42,.06)] backdrop-blur">
      <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3">
        <span className="mr-auto text-caption text-ink-400">{dirty ? 'Unsaved changes' : ''}</span>
        <Button variant="secondary" onClick={onCancel} disabled={busy}>Cancel</Button>
        <Button type="submit" disabled={busy || disabled}>
          {label.startsWith('Send') ? <Send /> : <Save />}
          {busy ? 'Saving…' : label}
        </Button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- edit

interface EditValues {
  title: string
  specialty: string
  hospital: string
  locality: string
  city: string
  about: string
  mobile: string
  email: string
  commission: string
  video: string
  audio: string
  clinic: string
}

const fromDoctor = (d: DoctorDetail): EditValues => ({
  title: d.title ?? '',
  specialty: d.specialty,
  hospital: d.hospital,
  locality: d.locality,
  city: d.city,
  about: d.about,
  mobile: d.mobile,
  email: d.email,
  commission: d.commission.override === null ? '' : String(d.commission.override),
  video: d.fees.video === null ? '' : String(d.fees.video),
  audio: d.fees.audio === null ? '' : String(d.fees.audio),
  clinic: d.fees.clinic === null ? '' : String(d.fees.clinic),
})

function EditForm({ d }: { d: DoctorDetail }) {
  const router = useRouter()
  const readOnly = !can('doctors.edit')
  const canCommission = can('commissions.edit')
  const specialties = useResource(listSpecialtyOptions, 'specialties')
  const initial = useMemo(() => fromDoctor(d), [d])
  const [v, setV] = useState<EditValues>(initial)
  const [errors, setErrors] = useState<Errors>({})
  const [general, setGeneral] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const changed = (Object.keys(v) as (keyof EditValues)[]).filter((k) => v[k] !== initial[k])
  const dirty = !saved && changed.length > 0
  const leave = useLeaveGuard(dirty)
  const back = `/doctors/${encodeURIComponent(d.id)}`
  const set = (k: keyof EditValues, value: string) => {
    setV((x) => ({ ...x, [k]: value }))
    setErrors((e) => ({ ...e, [k]: undefined }))
    setGeneral(null)
  }

  function validate(): Errors {
    const e: Errors = {}
    if (v.title && (v.title.trim().length < 2 || v.title.length > 80)) e.title = '2 to 80 characters, or leave empty.'
    if (v.hospital && v.hospital.trim().length < 2) e.hospital = 'At least 2 characters, or leave empty.'
    if (v.locality && v.locality.trim().length < 2) e.locality = 'At least 2 characters, or leave empty.'
    if (v.about.length > 600) e.about = 'At most 600 characters.'
    if (!/^[6-9]\d{9}$/.test(digits(v.mobile))) e.mobile = 'A 10-digit Indian mobile number.'
    if (v.email.trim() && !EMAIL.test(v.email.trim())) e.email = 'Enter a valid email, or leave it empty.'
    if (v.commission.trim() && !(/^\d+(\.\d{1,2})?$/.test(v.commission.trim()) && Number(v.commission) <= 100)) e.commission = 'A number from 0 to 100, up to 2 decimals, or empty for the default.'
    for (const m of MODES) if (d.modes[m] && !(/^\d+(\.\d{1,2})?$/.test(v[m].trim()) && Number(v[m]) > 0)) e[m] = 'Enter the fee in rupees.'
    return e
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    if (busy || readOnly) return
    const problems = validate()
    setErrors(problems)
    if (Object.keys(problems).length) {
      setGeneral(`Fix the ${Object.keys(problems).length === 1 ? 'highlighted field' : `${Object.keys(problems).length} highlighted fields`}.`)
      document.getElementById(`doctor-${Object.keys(problems)[0]}`)?.focus()
      return
    }
    const input: DoctorUpdate = {}
    const has = (k: keyof EditValues) => changed.includes(k)
    if (has('title')) input.title = v.title.trim() || null
    if (has('specialty')) input.specialty = v.specialty
    if (has('hospital')) input.hospital = v.hospital.trim() || null
    if (has('locality')) input.locality = v.locality.trim() || null
    if (has('city')) input.city = v.city || null
    if (has('about')) input.about = v.about.trim() || null
    if (has('mobile')) input.mobile = digits(v.mobile)
    if (has('email')) input.email = v.email.trim() || null
    if (has('commission') && canCommission) input.commissionPct = v.commission.trim() ? Number(v.commission) : null
    const fees = Object.fromEntries(MODES.filter((m) => has(m) && d.modes[m]).map((m) => [m, Number(v[m])]))
    if (Object.keys(fees).length) input.fees = fees
    setBusy(true)
    try {
      const r = await updateDoctor(d.id, input)
      setSaved(true)
      toast.success(`${r.name} updated`)
      router.push(back)
    } catch (e) {
      const fields = serverErrors(e, { primarySpecialtyId: 'specialty', commissionPct: 'commission' })
      setErrors(fields)
      setGeneral(Object.keys(fields).length ? 'The server found problems: see the highlighted fields.' : errorText(e))
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const text = (k: keyof EditValues, label: string, o: { hint?: string; required?: boolean; span?: boolean; locked?: boolean } & React.ComponentProps<'input'> = {}) => {
    const { hint, required, span, locked, ...rest } = o
    const id = `doctor-${k}`
    return (
      <Field id={id} label={label} error={errors[k]} hint={hint} required={required} span={span} locked={locked}>
        <Input id={id} value={v[k]} onChange={(e) => set(k, e.target.value)} disabled={readOnly || busy || locked} aria-invalid={Boolean(errors[k])} aria-describedby={errors[k] ? `${id}-err` : hint ? `${id}-hint` : undefined} {...rest} />
      </Field>
    )
  }
  const specialtyNames = specialties.data?.map((s) => s.name) ?? SPECIALTIES.map((s) => s.name)
  const specialtyOptions = (v.specialty && !specialtyNames.includes(v.specialty) ? [v.specialty, ...specialtyNames] : specialtyNames).map((s) => ({ value: s, label: s }))
  const cities: string[] = CITIES.map((c) => c.city)
  const cityOptions = [{ value: '', label: 'Not set' }, ...(v.city && !cities.includes(v.city) ? [v.city, ...cities] : cities).map((c) => ({ value: c, label: c }))]

  return (
    <form onSubmit={submit} noValidate>
      <Link href={back} onClick={leave} className="mb-2 inline-flex items-center gap-1 text-body-sm text-ink-500 hover:text-ink-800">
        <ArrowLeft className="size-4" />
        {d.name}
      </Link>
      <PageHeader title={`Edit ${d.name}`} description={`${d.code} · joined ${date(d.joinedAt)}. Changes are recorded in the audit log.`} />
      {readOnly ? <p className="mb-4 flex items-center gap-2 rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600"><Lock className="size-4" />You can view this doctor. Editing needs the Doctors edit permission.</p> : null}
      {general ? <p role="alert" className="mb-4 rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">{general}</p> : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <Panel title="Practice" description="Shown to patients in the directory.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {text('title', 'Title', { maxLength: 80, placeholder: 'e.g. Senior Consultant' })}
              <Field id="doctor-specialty" label="Primary specialty" error={errors.specialty} hint="Verified at approval; change only with a reason on record.">
                <Select id="doctor-specialty" value={v.specialty} onValueChange={(x) => set('specialty', x)} options={specialtyOptions} ariaLabel="Primary specialty" disabled={readOnly || busy} invalid={Boolean(errors.specialty)} />
              </Field>
              {text('hospital', 'Hospital', { maxLength: 160 })}
              {text('locality', 'Locality', { maxLength: 120 })}
              <Field id="doctor-city" label="City" error={errors.city}>
                <Select id="doctor-city" value={v.city} onValueChange={(x) => set('city', x)} options={cityOptions} ariaLabel="City" placeholder="Not set" disabled={readOnly || busy} />
              </Field>
              <Field id="doctor-about" label="About" error={errors.about} hint={`${600 - v.about.length} characters left`} span>
                <Textarea id="doctor-about" value={v.about} onChange={(e) => set('about', e.target.value)} rows={4} maxLength={700} disabled={readOnly || busy} aria-invalid={Boolean(errors.about)} />
              </Field>
            </div>
          </Panel>

          <Panel title="Fees and commission" description="Apply to new bookings only.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {MODES.map((m) =>
                d.modes[m] ? (
                  <div key={m}>{text(m, `${MODE_LABEL[m]} fee (₹)`, { required: true, inputMode: 'decimal', className: 'tnum' })}</div>
                ) : (
                  <Field key={m} id={`doctor-${m}`} label={`${MODE_LABEL[m]} fee`} locked hint="Not offered: the doctor switches types on in the app.">
                    <Input id={`doctor-${m}`} value="Not offered" disabled readOnly />
                  </Field>
                ),
              )}
              <div className="sm:col-span-2">
                {text('commission', 'Commission override (%)', {
                  inputMode: 'decimal',
                  className: 'tnum',
                  placeholder: `Empty = ${d.commission.source === 'override' ? 'default' : `${d.commission.source === 'default' ? 'default' : 'rule'} (${d.commission.effective}%)`}`,
                  locked: !canCommission,
                  hint: canCommission ? 'Leave empty to use the default or a commission rule.' : 'Changing commission needs the Commissions edit permission.',
                })}
              </div>
            </div>
          </Panel>

          <Panel title="Sign-in contact" description="The mobile number is how the doctor signs in; changing it asks them to verify it again.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {text('mobile', 'Mobile', { required: true, type: 'tel', inputMode: 'tel', maxLength: 14, className: 'tnum' })}
              {text('email', 'Email', { type: 'email', inputMode: 'email', maxLength: 191, placeholder: 'Optional' })}
            </div>
          </Panel>
        </div>
        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          <Panel title="Managed elsewhere">
            <ul className="space-y-2 text-body-sm text-ink-600">
              <li className="flex gap-2"><Smartphone className="mt-0.5 size-4 shrink-0 text-ink-400" />Consultation types, schedule, time off, languages, clinic address and photo are the doctor’s to set in the app.</li>
              <li className="flex gap-2"><Lock className="mt-0.5 size-4 shrink-0 text-ink-400" />Name, registration, council and qualifications change through re-verification.</li>
            </ul>
          </Panel>
          <p className="flex gap-2 rounded-chip bg-ink-50 px-3 py-2 text-caption text-ink-500"><Info className="mt-0.5 size-3.5 shrink-0" />Every change is recorded in the doctor’s activity log with your name.</p>
        </aside>
      </div>
      {!readOnly ? <SaveBar dirty={dirty} busy={busy} label="Save changes" disabled={!dirty} onCancel={() => { if (leave()) router.push(back) }} /> : null}
    </form>
  )
}

export function EditDoctorScreen({ id }: { id: string }) {
  const fetcher = useCallback(() => getDoctor(id), [id])
  const res = useResource(fetcher, id)
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!res.data)
    return (
      <div className="space-y-4" aria-busy>
        <Skeleton className="h-8 w-64" />
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-40 w-full" />)}
      </div>
    )
  return <EditForm key={res.data.id} d={res.data} />
}

// ---------------------------------------------------------------- invite

const EMPTY_INVITE = { name: '', mobile: '', email: '', specialty: '', city: '', council: '', regNo: '' }
type InviteValues = typeof EMPTY_INVITE

export function NewDoctorScreen() {
  const router = useRouter()
  const readOnly = !can('doctors.edit')
  const councils = useResource(listCouncilOptions, 'councils')
  const [v, setV] = useState<InviteValues>(EMPTY_INVITE)
  const [errors, setErrors] = useState<Errors>({})
  const [general, setGeneral] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const dirty = !saved && Object.values(v).some(Boolean)
  const leave = useLeaveGuard(dirty)
  const set = (k: keyof InviteValues, value: string) => {
    setV((x) => ({ ...x, [k]: value }))
    setErrors((e) => ({ ...e, [k]: undefined }))
    setGeneral(null)
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    if (busy || readOnly) return
    const e: Errors = {}
    if (v.name.trim().length < 2) e.name = 'At least 2 characters.'
    if (!/^[6-9]\d{9}$/.test(digits(v.mobile))) e.mobile = 'A 10-digit Indian mobile number.'
    if (v.email.trim() && !EMAIL.test(v.email.trim())) e.email = 'Enter a valid email, or leave it empty.'
    if (v.regNo.trim() && !REG_NO.test(v.regNo.trim())) e.regNo = 'As printed on the certificate, e.g. TSMC/FMR/12345.'
    setErrors(e)
    if (Object.keys(e).length) {
      setGeneral('Fix the highlighted fields.')
      document.getElementById(`invite-${Object.keys(e)[0]}`)?.focus()
      return
    }
    setBusy(true)
    try {
      await inviteDoctor({ ...v, name: v.name.trim(), mobile: digits(v.mobile), email: v.email.trim(), regNo: v.regNo.trim() })
      setSaved(true)
      toast.success(LIVE ? 'Doctor invited. They set a password with “Forgot password”, then submit their documents for verification.' : 'Invite sent. Application added to the verification queue.')
      router.push(`/doctors?verificationStatus=draft&q=${encodeURIComponent(digits(v.mobile))}`)
    } catch (err) {
      const fields = serverErrors(err, { specialtyId: 'specialty', councilId: 'council' })
      setErrors(fields)
      setGeneral(Object.keys(fields).length ? 'The server found problems: see the highlighted fields.' : errorText(err))
      toast.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const text = (k: keyof InviteValues, label: string, o: { hint?: string; required?: boolean; span?: boolean } & React.ComponentProps<'input'> = {}) => {
    const { hint, required, span, ...rest } = o
    const id = `invite-${k}`
    return (
      <Field id={id} label={label} error={errors[k]} hint={hint} required={required} span={span}>
        <Input id={id} value={v[k]} onChange={(e) => set(k, e.target.value)} disabled={readOnly || busy} aria-invalid={Boolean(errors[k])} {...rest} />
      </Field>
    )
  }
  const select = (k: keyof InviteValues, label: string, options: string[], hint?: string) => (
    <Field id={`invite-${k}`} label={label} error={errors[k]} hint={hint}>
      <Select id={`invite-${k}`} value={v[k]} onValueChange={(x) => set(k, x)} options={[{ value: '', label: 'Not set' }, ...options.map((o) => ({ value: o, label: o }))]} placeholder="Not set" ariaLabel={label} disabled={readOnly || busy} invalid={Boolean(errors[k])} />
    </Field>
  )

  return (
    <form onSubmit={submit} noValidate>
      <Link href="/doctors" onClick={leave} className="mb-2 inline-flex items-center gap-1 text-body-sm text-ink-500 hover:text-ink-800"><ArrowLeft className="size-4" />All doctors</Link>
      <PageHeader title="Invite a doctor" description="Creates their account. They set a password, fill in their profile and submit documents, which then appear in the verification queue." />
      {readOnly ? <p className="mb-4 flex items-center gap-2 rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600"><Lock className="size-4" />Inviting doctors needs the Doctors edit permission.</p> : null}
      {general ? <p role="alert" className="mb-4 rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">{general}</p> : null}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <Panel title="Doctor">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {text('name', 'Full name', { required: true, maxLength: 120, placeholder: 'Dr. Ananya Rao', span: true })}
              {text('mobile', 'Mobile', { required: true, type: 'tel', inputMode: 'tel', maxLength: 14, className: 'tnum', hint: 'They sign in with this number.' })}
              {text('email', 'Email', { type: 'email', maxLength: 191, placeholder: 'Optional' })}
            </div>
          </Panel>
          <Panel title="Prefill (optional)" description="The doctor confirms these in their declaration; the reviewer checks them against the council register.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {select('specialty', 'Specialty', SPECIALTIES.map((s) => s.name))}
              {select('city', 'City', CITIES.map((c) => c.city))}
              {select('council', 'State medical council', councils.data ?? [], councils.error ? `Couldn’t load the councils: ${councils.error}` : undefined)}
              {text('regNo', 'Registration number', { placeholder: 'TSMC/FMR/12345', className: 'tnum' })}
            </div>
          </Panel>
        </div>
        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          <Panel title="What happens next">
            <ol className="list-decimal space-y-1.5 pl-4 text-body-sm text-ink-600">
              <li>They open the KDC+ Doctor app and set a password with “Forgot password”.</li>
              <li>They add qualifications, fees, schedule and upload documents.</li>
              <li>The application enters the <Link className="text-brand-700 underline" href="/doctors/verification">verification queue</Link>.</li>
            </ol>
          </Panel>
        </aside>
      </div>
      {!readOnly ? <SaveBar dirty={dirty} busy={busy} label="Send invite" onCancel={() => { if (leave()) router.push('/doctors') }} /> : null}
    </form>
  )
}
