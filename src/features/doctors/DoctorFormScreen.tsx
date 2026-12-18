'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowLeft, Info, Lock, Plus, Save, Smartphone, Trash2 } from 'lucide-react'
import { ErrorState, PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { LIVE } from '@/lib/api/config'
import { ApiError, errorText } from '@/lib/api/errors'
import { date } from '@/lib/format'
import { cn } from '@/lib/utils'
import { getDoctor, listSpecialtyOptions, replaceDoctorQualifications, updateDoctor, type DoctorUpdate, type QualificationInput } from '@/services/doctors.service'
import { CITIES, SPECIALTIES } from '@/services/reference.service'
import { listCouncilOptions, registerDoctor, type DoctorDocumentType } from '@/services/verification.service'
import { can } from '@/store/session.store'
import type { ConsultMode, DoctorDetail } from '@/types'
import { MODE_LABEL } from './shared'

/** Audio consultations are retired: legacy audio fees stay on the record but aren't edited here. */
const MODES: ConsultMode[] = ['video', 'clinic']
const digits = (s: string) => s.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '')
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const LANGUAGES = ['English', 'Hindi', 'Telugu', 'Tamil', 'Kannada', 'Marathi', 'Malayalam']
const GENDERS = [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }, { value: 'other', label: 'Other' }]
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
          <Save />
          {busy ? 'Saving…' : label}
        </Button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- edit

interface EditValues {
  name: string
  gender: string
  regNo: string
  council: string
  qualification: string
  experience: string
  subSpecialty: string
  languages: string
  clinicName: string
  clinicAddress: string
  pincode: string
  clinicPhone: string
  modeVideo: string
  modeClinic: string
  freeFollowUp: string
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

const on = (b: boolean) => (b ? '1' : '')
const fromDoctor = (d: DoctorDetail): EditValues => ({
  name: d.name,
  gender: d.gender.toLowerCase(),
  regNo: d.regNo,
  council: d.council,
  qualification: d.qualification,
  experience: d.experience === null ? '' : String(d.experience),
  subSpecialty: d.subSpecialty ?? '',
  languages: d.languages.join('|'),
  clinicName: d.clinic.name ?? '',
  clinicAddress: d.clinic.address ?? '',
  pincode: d.clinic.pincode ?? '',
  clinicPhone: d.clinic.phone ?? '',
  modeVideo: on(d.modes.video),
  modeClinic: on(d.modes.clinic),
  freeFollowUp: on(d.freeFollowUp),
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

function EditForm({ d, otherDirty = false }: { d: DoctorDetail; otherDirty?: boolean }) {
  const router = useRouter()
  const readOnly = !can('doctors.edit')
  const canCommission = can('commissions.edit')
  // Name, registration, council and qualifications are what verifiers checked: changing them needs their permission (server-enforced).
  const canVerify = can('verification.approve')
  const specialties = useResource(listSpecialtyOptions, 'specialties')
  const councils = useResource(listCouncilOptions, 'councils')
  const initial = useMemo(() => fromDoctor(d), [d])
  const [v, setV] = useState<EditValues>(initial)
  const [errors, setErrors] = useState<Errors>({})
  const [general, setGeneral] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const changed = (Object.keys(v) as (keyof EditValues)[]).filter((k) => v[k] !== initial[k])
  const dirty = !saved && changed.length > 0
  const leave = useLeaveGuard(dirty || otherDirty)
  const back = `/doctors/${encodeURIComponent(d.id)}`
  const set = (k: keyof EditValues, value: string) => {
    setV((x) => ({ ...x, [k]: value }))
    setErrors((e) => ({ ...e, [k]: undefined }))
    setGeneral(null)
  }

  const offers = (m: ConsultMode) => (m === 'video' ? v.modeVideo : m === 'clinic' ? v.modeClinic : on(d.modes[m])) === '1'
  const langs = v.languages ? v.languages.split('|') : []

  function validate(): Errors {
    const e: Errors = {}
    // Verified fields are checked only when changed: locked without verification.approve, a legacy value mustn't block other edits.
    if (changed.includes('name') && (v.name.trim().length < 3 || v.name.length > 120)) e.name = '3 to 120 characters.'
    // The server can't clear these once set (an empty value would be silently skipped).
    if (changed.includes('regNo') && v.regNo.trim() && !REG_NO.test(v.regNo.trim())) e.regNo = 'As printed on the certificate, e.g. TSMC/FMR/12345.'
    else if (!v.regNo.trim() && initial.regNo) e.regNo = 'The registration number can be corrected but not removed.'
    if (changed.includes('qualification') && v.qualification.trim() && v.qualification.trim().length < 2) e.qualification = 'At least 2 characters.'
    else if (!v.qualification.trim() && initial.qualification) e.qualification = 'The qualification summary can be corrected but not removed.'
    if (v.experience.trim() && !(/^\d{1,2}$/.test(v.experience.trim()) && Number(v.experience) <= 70)) e.experience = 'Whole years, 0 to 70.'
    else if (!v.experience.trim() && initial.experience) e.experience = 'Experience can be corrected but not removed.'
    if (v.subSpecialty.trim() && v.subSpecialty.trim().length < 2) e.subSpecialty = 'At least 2 characters, or leave empty.'
    if (!langs.length) e.languages = 'Select at least one language.'
    if (v.clinicName.trim() && v.clinicName.trim().length < 2) e.clinicName = 'At least 2 characters, or leave empty.'
    if (v.clinicAddress.trim() && v.clinicAddress.trim().length < 5) e.clinicAddress = 'At least 5 characters, or leave empty.'
    if (v.modeClinic && (!v.clinicAddress.trim() || !v.city)) e.clinicAddress = 'Clinic visits need the clinic address and city.'
    if (v.pincode.trim() && !/^[1-9]\d{5}$/.test(v.pincode.trim())) e.pincode = 'A 6-digit PIN code.'
    if (v.clinicPhone.trim() && digits(v.clinicPhone).length !== 10) e.clinicPhone = 'A 10-digit number (landline with STD code).'
    if (d.verifiedAt && d.status !== 'inactive' && !v.modeVideo && !v.modeClinic && !d.modes.audio) e.modeVideo = 'A verified doctor must offer at least one consultation type.'
    if (v.title && (v.title.trim().length < 2 || v.title.length > 80)) e.title = '2 to 80 characters, or leave empty.'
    if (v.hospital && v.hospital.trim().length < 2) e.hospital = 'At least 2 characters, or leave empty.'
    if (v.locality && v.locality.trim().length < 2) e.locality = 'At least 2 characters, or leave empty.'
    if (v.about.length > 600) e.about = 'At most 600 characters.'
    if (!/^[6-9]\d{9}$/.test(digits(v.mobile))) e.mobile = 'A 10-digit Indian mobile number.'
    if (v.email.trim() && !EMAIL.test(v.email.trim())) e.email = 'Enter a valid email, or leave it empty.'
    if (v.commission.trim() && !(/^\d+(\.\d{1,2})?$/.test(v.commission.trim()) && Number(v.commission) <= 100)) e.commission = 'A number from 0 to 100, up to 2 decimals, or empty for the default.'
    for (const m of MODES) if (offers(m) && !(/^\d+(\.\d{1,2})?$/.test(v[m].trim()) && Number(v[m]) > 0)) e[m] = 'Enter the fee in rupees.'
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
    if (has('name')) input.name = v.name.trim()
    if (has('gender') && v.gender) input.gender = v.gender as DoctorUpdate['gender']
    if (has('regNo') && v.regNo.trim()) input.regNo = v.regNo.trim().toUpperCase()
    if (has('council') && v.council) input.council = v.council
    if (has('qualification') && v.qualification.trim()) input.qualification = v.qualification.trim()
    if (has('experience') && v.experience.trim()) input.experienceYears = Number(v.experience)
    if (has('subSpecialty')) input.subSpecialty = v.subSpecialty.trim() || null
    if (has('languages')) input.languages = langs
    if (has('clinicName')) input.clinicName = v.clinicName.trim() || null
    if (has('clinicAddress')) input.clinicAddress = v.clinicAddress.trim() || null
    if (has('pincode')) input.pincode = v.pincode.trim() || null
    if (has('clinicPhone')) input.clinicPhone = digits(v.clinicPhone) || null
    if (has('freeFollowUp')) input.freeFollowUp = v.freeFollowUp === '1'
    const modes: DoctorUpdate['modes'] = {}
    if (has('modeVideo')) modes.video = v.modeVideo === '1'
    if (has('modeClinic')) modes.clinic = v.modeClinic === '1'
    if (Object.keys(modes).length) input.modes = modes
    if (has('title')) input.title = v.title.trim() || null
    if (has('specialty')) input.specialty = v.specialty
    if (has('hospital')) input.hospital = v.hospital.trim() || null
    if (has('locality')) input.locality = v.locality.trim() || null
    if (has('city')) input.city = v.city || null
    if (has('about')) input.about = v.about.trim() || null
    if (has('mobile')) input.mobile = digits(v.mobile)
    if (has('email')) input.email = v.email.trim() || null
    if (otherDirty && !window.confirm('Your qualification changes below aren’t saved and will be lost. Save this form anyway?')) return
    if (has('commission') && canCommission) input.commissionPct = v.commission.trim() ? Number(v.commission) : null
    const fees = Object.fromEntries(MODES.filter((m) => offers(m) && (has(m) || (m === 'video' ? has('modeVideo') : has('modeClinic')))).map((m) => [m, Number(v[m])]))
    if (Object.keys(fees).length) input.fees = fees
    setBusy(true)
    try {
      const r = await updateDoctor(d.id, input)
      setSaved(true)
      toast.success(`${r.name} updated`)
      router.push(back)
    } catch (e) {
      const fields = serverErrors(e, { primarySpecialtyId: 'specialty', commissionPct: 'commission', councilId: 'council', experienceYears: 'experience', modes: 'modeVideo' })
      // A duplicate (409) names mobile, email or registration: put it on the one this save changed.
      if (e instanceof ApiError && e.status === 409 && !Object.keys(e.fields).length) {
        const field = (['mobile', 'email', 'regNo'] as const).find((k) => changed.includes(k))
        for (const k of ['mobile', 'email']) delete fields[k]
        if (field) fields[field] = e.message
      }
      // Errors on fields this form doesn't show (the retired audio fee, map pin…) go in the banner.
      const hidden = Object.entries(fields).filter(([k]) => !(k in initial) || k === 'audio' || k === 'modeClinic' || k === 'freeFollowUp').map(([k, m]) => `${k === 'audio' ? 'Audio fee' : k}: ${m}`)
      setErrors(fields)
      setGeneral(hidden.length ? hidden.join(' ') : Object.keys(fields).length ? 'The server found problems: see the highlighted fields.' : errorText(e))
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
  const councilNames = councils.data ?? []
  const councilOptions = [...(v.council && !councilNames.includes(v.council) ? [v.council] : []), ...councilNames].map((c) => ({ value: c, label: c }))
  const toggle = (k: 'modeVideo' | 'modeClinic' | 'freeFollowUp', label: string, hint: string) => (
    <label className="flex items-start justify-between gap-3 rounded-chip border border-ink-100 px-3 py-2.5">
      <span>
        <span className="block text-body-sm font-medium text-ink-800">{label}</span>
        <span className="block text-caption text-ink-400">{hint}</span>
      </span>
      <Switch checked={v[k] === '1'} onCheckedChange={(x) => { set(k, on(x)); if (k !== 'freeFollowUp') setErrors((er) => ({ ...er, modeVideo: undefined })) }} disabled={readOnly || busy} aria-label={label} />
    </label>
  )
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
          <Panel title="Identity and registration" description={canVerify ? 'Verified at approval. Correct these only with evidence; the old values are kept in the audit log.' : 'Name, registration, council and qualification were verified: changing them needs the Verification approve permission.'}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {text('name', 'Full name', { required: true, maxLength: 120, placeholder: 'Dr. Ananya Rao', locked: !canVerify })}
              <Field id="doctor-gender" label="Gender" error={errors.gender}>
                <Select id="doctor-gender" value={v.gender} onValueChange={(x) => set('gender', x)} options={GENDERS} ariaLabel="Gender" placeholder="Not given" disabled={readOnly || busy} />
              </Field>
              {text('regNo', 'Registration number', { maxLength: 30, placeholder: 'TSMC/FMR/12345', className: 'uppercase', locked: !canVerify })}
              <Field id="doctor-council" label="Medical council" error={errors.council} locked={!canVerify}>
                <Select id="doctor-council" value={v.council} onValueChange={(x) => set('council', x)} options={councilOptions} ariaLabel="Medical council" placeholder="Not set" disabled={readOnly || busy || !canVerify || !councilOptions.length} invalid={Boolean(errors.council)} />
              </Field>
              {text('qualification', 'Qualification summary', { maxLength: 160, placeholder: 'MBBS, MD (General Medicine)', locked: !canVerify })}
              {text('experience', 'Experience (years)', { inputMode: 'numeric', maxLength: 2, className: 'tnum' })}
            </div>
          </Panel>

          <Panel title="Practice" description="Shown to patients in the directory.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {text('title', 'Title', { maxLength: 80, placeholder: 'e.g. Senior Consultant' })}
              <Field id="doctor-specialty" label="Primary specialty" error={errors.specialty} hint="Verified at approval; change only with a reason on record.">
                <Select id="doctor-specialty" value={v.specialty} onValueChange={(x) => set('specialty', x)} options={specialtyOptions} ariaLabel="Primary specialty" disabled={readOnly || busy} invalid={Boolean(errors.specialty)} />
              </Field>
              {text('subSpecialty', 'Sub-specialty', { maxLength: 80, placeholder: 'Optional' })}
              {text('hospital', 'Hospital', { maxLength: 160 })}
              {text('locality', 'Locality', { maxLength: 120 })}
              <Field id="doctor-city" label="City" error={errors.city}>
                <Select id="doctor-city" value={v.city} onValueChange={(x) => set('city', x)} options={cityOptions} ariaLabel="City" placeholder="Not set" disabled={readOnly || busy} />
              </Field>
              <Field id="doctor-languages" label="Languages spoken" error={errors.languages} span required>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label="Languages spoken">
                  {LANGUAGES.map((l) => (
                    <label key={l} className="inline-flex items-center gap-2 text-body-sm text-ink-700">
                      <Checkbox
                        checked={langs.includes(l)}
                        onCheckedChange={(x) => set('languages', (x ? [...langs, l] : langs.filter((y) => y !== l)).sort((a, b) => LANGUAGES.indexOf(a) - LANGUAGES.indexOf(b)).join('|'))}
                        disabled={readOnly || busy}
                      />
                      {l}
                    </label>
                  ))}
                </div>
              </Field>
              <Field id="doctor-about" label="About" error={errors.about} hint={`${600 - v.about.length} characters left`} span>
                <Textarea id="doctor-about" value={v.about} onChange={(e) => set('about', e.target.value)} rows={4} maxLength={700} disabled={readOnly || busy} aria-invalid={Boolean(errors.about)} />
              </Field>
            </div>
          </Panel>

          <Panel title="Clinic" description="Needed for in-person visits. Shown to patients with the booking.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {text('clinicName', 'Clinic name', { maxLength: 160, placeholder: 'Optional' })}
              {text('clinicPhone', 'Clinic phone', { type: 'tel', inputMode: 'tel', maxLength: 16, className: 'tnum', placeholder: 'Optional' })}
              {text('clinicAddress', 'Clinic address', { maxLength: 255, span: true })}
              {text('pincode', 'PIN code', { inputMode: 'numeric', maxLength: 6, className: 'tnum' })}
            </div>
          </Panel>

          <Panel title="Consultation types" description="What patients can book. Switching a type on needs its fee below.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {toggle('modeVideo', 'Video consultations', 'Online, from the app')}
              {toggle('modeClinic', 'Clinic visits', 'In person at the clinic address')}
              <div className="sm:col-span-2">{toggle('freeFollowUp', 'Free follow-up', 'Patients get one free follow-up after a consultation')}</div>
              {errors.modeVideo ? <p role="alert" className="text-caption text-critical-700 sm:col-span-2">{errors.modeVideo}</p> : null}
            </div>
          </Panel>

          <Panel title="Fees and commission" description="Apply to new bookings only.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {MODES.map((m) =>
                offers(m) ? (
                  <div key={m}>{text(m, `${MODE_LABEL[m]} fee (₹)`, { required: true, inputMode: 'decimal', className: 'tnum' })}</div>
                ) : (
                  <Field key={m} id={`doctor-${m}`} label={`${MODE_LABEL[m]} fee`} locked hint="Not offered: switch it on under Consultation types.">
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
              <li className="flex gap-2"><Smartphone className="mt-0.5 size-4 shrink-0 text-ink-400" />Schedule, time off and profile photo are set by the doctor in the app.</li>
              <li className="flex gap-2"><Lock className="mt-0.5 size-4 shrink-0 text-ink-400" />Status, sign-in blocks and Apollo listing are on the doctor’s page.</li>
            </ul>
          </Panel>
          <p className="flex gap-2 rounded-chip bg-ink-50 px-3 py-2 text-caption text-ink-500"><Info className="mt-0.5 size-3.5 shrink-0" />Every change is recorded in the doctor’s activity log with your name.</p>
        </aside>
      </div>
      {!readOnly ? <SaveBar dirty={dirty} busy={busy} label="Save changes" disabled={!dirty} onCancel={() => { if (leave()) router.push(back) }} /> : null}
    </form>
  )
}

type QualRow = { degree: string; institution: string; yearFrom: string; yearTo: string }
const toRows = (d: DoctorDetail): QualRow[] => d.qualifications.map((q) => ({ degree: q.degree, institution: q.institution, yearFrom: String(q.yearFrom), yearTo: q.yearTo === null ? '' : String(q.yearTo) }))

const EMPTY_QUAL: QualRow = { degree: '', institution: '', yearFrom: '', yearTo: '' }
const toQualInput = (q: QualRow): QualificationInput => ({ degree: q.degree.trim(), institution: q.institution.trim(), yearFrom: Number(q.yearFrom), yearTo: q.yearTo ? Number(q.yearTo) : null })

/** Problems by "row.column". */
function checkQualRows(rows: QualRow[]): Errors {
  const e: Errors = {}
  const year = new Date().getFullYear()
  rows.forEach((q, i) => {
    if (q.degree.trim().length < 2) e[`${i}.degree`] = 'Required'
    if (q.institution.trim().length < 2) e[`${i}.institution`] = 'Required'
    const from = Number(q.yearFrom)
    if (!/^\d{4}$/.test(q.yearFrom) || from < 1950 || from > year) e[`${i}.yearFrom`] = `1950–${year}`
    if (q.yearTo && (!/^\d{4}$/.test(q.yearTo) || Number(q.yearTo) < from || Number(q.yearTo) > 2100)) e[`${i}.yearTo`] = 'After the start year, or empty'
  })
  return e
}

function QualificationRows({ rows, errors, disabled, onEdit, onRemove }: { rows: QualRow[]; errors: Errors; disabled: boolean; onEdit: (i: number, k: keyof QualRow, value: string) => void; onRemove: (i: number) => void }) {
  const cell = (i: number, k: keyof QualRow, label: string, o: React.ComponentProps<'input'> = {}) => (
    <div>
      <Label htmlFor={`q-${i}-${k}`} className="sr-only">{label}</Label>
      <Input id={`q-${i}-${k}`} placeholder={label} value={rows[i]![k]} onChange={(e) => onEdit(i, k, e.target.value)} disabled={disabled} aria-invalid={Boolean(errors[`${i}.${k}`])} {...o} />
      {errors[`${i}.${k}`] ? <p className="mt-1 text-caption text-critical-700">{errors[`${i}.${k}`]}</p> : null}
    </div>
  )

  return (
    <div className="space-y-2">
      {rows.length ? (
        <div className="hidden grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_90px_90px_36px] gap-2 px-0.5 text-caption text-ink-400 sm:grid">
          <span>Degree</span><span>Institution</span><span>From</span><span>To</span><span />
        </div>
      ) : null}
      {rows.map((_, i) => (
        <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_90px_90px_36px]">
          {cell(i, 'degree', 'Degree', { maxLength: 80 })}
          {cell(i, 'institution', 'Institution', { maxLength: 160 })}
          {cell(i, 'yearFrom', 'From', { inputMode: 'numeric', maxLength: 4, className: 'tnum' })}
          {cell(i, 'yearTo', 'To (empty: studying)', { inputMode: 'numeric', maxLength: 4, className: 'tnum' })}
          <Button type="button" variant="ghost" size="icon" aria-label={`Remove qualification ${i + 1}`} disabled={disabled} onClick={() => onRemove(i)}>
            <Trash2 />
          </Button>
        </div>
      ))}
    </div>
  )
}

/** The itemised degrees. Saved on their own (PUT …/qualifications); works after approval too. */
function QualificationsPanel({ d, onDirtyChange }: { d: DoctorDetail; onDirtyChange?: (dirty: boolean) => void }) {
  const readOnly = !can('doctors.edit') || !can('verification.approve')
  const [saved, setSaved] = useState(() => toRows(d))
  const [rows, setRows] = useState(saved)
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  const dirty = JSON.stringify(rows) !== JSON.stringify(saved)
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange])
  const edit = (i: number, k: keyof QualRow, value: string) => {
    setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: value } : x)))
    setErrors((e) => ({ ...e, [`${i}.${k}`]: undefined, list: undefined }))
  }

  async function save() {
    const e: Errors = rows.length ? checkQualRows(rows) : { list: 'Add at least one qualification.' }
    setErrors(e)
    if (Object.keys(e).length) return
    const items = rows.map(toQualInput)
    setBusy(true)
    try {
      const next = toRows(await replaceDoctorQualifications(d.id, items))
      setSaved(next)
      setRows(next)
      toast.success('Qualifications updated')
    } catch (err) {
      const fields: Errors = {}
      if (err instanceof ApiError) for (const [k, m] of Object.entries(err.fields)) if (m?.[0]) fields[k.replace(/^items\./, '')] = m[0]
      setErrors(Object.keys(fields).length ? fields : { list: errorText(err) })
      toast.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Qualifications" description={readOnly ? 'The itemised degrees patients see. Changing them needs the Doctors edit and Verification approve permissions.' : 'The itemised degrees patients see. Saved separately from the form above; changes are audited.'}>
      <div className="space-y-2">
        <QualificationRows rows={rows} errors={errors} disabled={readOnly || busy} onEdit={edit} onRemove={(i) => setRows((r) => r.filter((_, j) => j !== i))} />
        {errors.list ? <p role="alert" className="text-caption text-critical-700">{errors.list}</p> : null}
        {!readOnly ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button type="button" variant="secondary" disabled={busy || rows.length >= 10} onClick={() => setRows((r) => [...r, EMPTY_QUAL])}>
              <Plus />
              Add qualification
            </Button>
            <span className="ml-auto text-caption text-ink-400">{dirty ? 'Unsaved changes' : ''}</span>
            {dirty ? <Button type="button" variant="secondary" disabled={busy} onClick={() => { setRows(saved); setErrors({}) }}>Reset</Button> : null}
            <Button type="button" disabled={busy || !dirty} onClick={save}>
              <Save />
              {busy ? 'Saving…' : 'Save qualifications'}
            </Button>
          </div>
        ) : null}
      </div>
    </Panel>
  )
}

export function EditDoctorScreen({ id }: { id: string }) {
  const fetcher = useCallback(() => getDoctor(id), [id])
  const res = useResource(fetcher, id)
  const [qualsDirty, setQualsDirty] = useState(false)
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!res.data)
    return (
      <div className="space-y-4" aria-busy>
        <Skeleton className="h-8 w-64" />
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-40 w-full" />)}
      </div>
    )
  return (
    <>
      <EditForm key={res.data.id} d={res.data} otherDirty={qualsDirty} />
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <QualificationsPanel key={`q-${res.data.id}`} d={res.data} onDirtyChange={setQualsDirty} />
      </div>
    </>
  )
}

// ---------------------------------------------------------------- add

const DOCUMENTS: { type: DoctorDocumentType; label: string }[] = [
  { type: 'registration', label: 'Medical registration' },
  { type: 'qualification', label: 'Qualification certificate' },
  { type: 'photo', label: 'Profile photograph' },
  { type: 'government_id', label: 'Government photo ID' },
]
const EMPTY_DOCTOR = {
  name: '', mobile: '', email: '', gender: '', regNo: '', council: '', qualification: '', experience: '',
  specialty: '', subSpecialty: '', title: '', hospital: '', languages: '', about: '', clinicName: '', clinicPhone: '', clinicAddress: '', city: '', locality: '', pincode: '',
  modeVideo: '', modeClinic: '', freeFollowUp: '', video: '', clinic: '',
}
type NewValues = typeof EMPTY_DOCTOR

/** Every registration detail the doctor app asks for. Only name and mobile are required; the doctor adds the rest in the app. */
export function NewDoctorScreen({ forHospital = false }: { forHospital?: boolean }) {
  const router = useRouter()
  const readOnly = !can(forHospital ? 'hospital.edit' : 'doctors.edit')
  const home = forHospital ? '/hospital/applications' : '/doctors'
  const councils = useResource(listCouncilOptions, 'councils')
  const specialties = useResource(listSpecialtyOptions, 'specialties')
  const [v, setV] = useState<NewValues>(EMPTY_DOCTOR)
  const [more, setMore] = useState<string[]>([])
  const [quals, setQuals] = useState<QualRow[]>([])
  const [docs, setDocs] = useState<Partial<Record<DoctorDocumentType, File>>>({})
  const [errors, setErrors] = useState<Errors>({})
  const [general, setGeneral] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const dirty = !saved && (Object.values(v).some(Boolean) || more.length > 0 || quals.length > 0 || Object.keys(docs).length > 0)
  const leave = useLeaveGuard(dirty)
  const off = readOnly || busy
  const clear = (k: string) => {
    setErrors((e) => ({ ...e, [k]: undefined }))
    setGeneral(null)
  }
  const set = (k: keyof NewValues, value: string) => {
    setV((x) => ({ ...x, [k]: value }))
    clear(k)
  }
  const langs = v.languages ? v.languages.split('|') : []

  function validate(): Errors {
    const e: Errors = {}
    const t = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim()])) as NewValues
    if (t.name.length < 3) e.name = '3 to 120 characters.'
    if (!/^[6-9]\d{9}$/.test(digits(v.mobile))) e.mobile = 'A 10-digit Indian mobile number.'
    if (t.email && !EMAIL.test(t.email)) e.email = 'Enter a valid email, or leave it empty.'
    if (t.regNo && !REG_NO.test(t.regNo)) e.regNo = 'As printed on the certificate, e.g. TSMC/FMR/12345.'
    if (t.regNo && !t.council) e.council = 'Choose the council that issued the registration number.'
    if (t.experience && !(/^\d{1,2}$/.test(t.experience) && Number(t.experience) <= 70)) e.experience = 'Whole years, 0 to 70.'
    for (const k of ['qualification', 'title', 'subSpecialty', 'hospital', 'clinicName', 'locality'] as const) if (t[k].length === 1) e[k] = 'At least 2 characters, or leave empty.'
    if (t.clinicAddress && t.clinicAddress.length < 5) e.clinicAddress = 'At least 5 characters, or leave empty.'
    if (t.modeClinic && (!t.clinicAddress || !t.city)) e.clinicAddress = 'Clinic visits need the clinic address and city.'
    if (t.pincode && !/^[1-9]\d{5}$/.test(t.pincode)) e.pincode = 'A 6-digit PIN code.'
    if (t.clinicPhone && digits(t.clinicPhone).length !== 10) e.clinicPhone = 'A 10-digit number (landline with STD code).'
    if (t.about.length > 600) e.about = 'At most 600 characters.'
    for (const [m, offered] of [['video', t.modeVideo], ['clinic', t.modeClinic]] as const) if (offered && !(/^\d+(\.\d{1,2})?$/.test(t[m]) && Number(t[m]) > 0)) e[m] = 'Enter the fee in rupees.'
    return { ...e, ...checkQualRows(quals) }
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault()
    if (off) return
    const e = validate()
    setErrors(e)
    const first = Object.keys(e)[0]
    if (first) {
      setGeneral('Fix the highlighted fields.')
      // A qualification cell's error key is "row.column", its input id q-row-column.
      document.getElementById(/^\d/.test(first) ? `q-${first.replace('.', '-')}` : `new-${first}`)?.focus()
      return
    }
    const opt = (k: keyof NewValues) => v[k].trim() || undefined
    setBusy(true)
    try {
      const r = await registerDoctor({
        name: v.name.trim(),
        mobile: digits(v.mobile),
        email: opt('email'),
        gender: opt('gender'),
        regNo: opt('regNo'),
        council: v.council,
        qualification: opt('qualification'),
        experienceYears: v.experience.trim() ? Number(v.experience) : undefined,
        specialty: v.specialty,
        additionalSpecialties: more.filter((s) => s !== v.specialty),
        subSpecialty: opt('subSpecialty'),
        title: opt('title'),
        hospital: opt('hospital'),
        languages: langs.length ? langs : undefined,
        about: opt('about'),
        clinicName: opt('clinicName'),
        clinicPhone: digits(v.clinicPhone) || undefined,
        clinicAddress: opt('clinicAddress'),
        city: opt('city'),
        locality: opt('locality'),
        pincode: opt('pincode'),
        modes: { video: v.modeVideo === '1', clinic: v.modeClinic === '1' },
        fees: { video: v.modeVideo ? Number(v.video) : undefined, clinic: v.modeClinic ? Number(v.clinic) : undefined },
        freeFollowUp: v.freeFollowUp === '1',
        qualifications: quals.map(toQualInput),
        documents: DOCUMENTS.flatMap((d) => (docs[d.type] ? [{ type: d.type, file: docs[d.type]! }] : [])),
      }, forHospital)
      setSaved(true)
      if (r.submitted) toast.success(`${v.name.trim()} added and sent to ${forHospital ? 'KDC+ for verification' : 'the verification queue'}`, { description: 'They set their password with “Forgot password” in the doctor app.' })
      else toast.success(`${v.name.trim()} added as a draft`, { description: `Still needed before verification: ${r.missing.join('; ')}. The doctor can add these in the app.`, duration: 12_000 })
      router.push(forHospital ? home : LIVE ? `/doctors/${encodeURIComponent(r.id)}` : '/doctors/verification')
    } catch (err) {
      const fields = serverErrors(err, { primarySpecialtyId: 'specialty', additionalSpecialtyIds: 'more', councilId: 'council', experienceYears: 'experience', photoFileId: 'documents' })
      for (const [k, m] of Object.entries(fields)) {
        if (k.startsWith('qualifications.')) fields[k.slice('qualifications.'.length)] = m
        if (k.startsWith('documents.')) fields[k.split('.')[1]!] = m
      }
      // A duplicate: the message names the field.
      if (err instanceof ApiError && err.status === 409) {
        delete fields.mobile
        delete fields.email
        fields[/registration/i.test(err.message) ? 'regNo' : /email/i.test(err.message) ? 'email' : 'mobile'] = err.message
      }
      const shown = Object.keys(fields).length > 0
      setErrors(fields)
      setGeneral(shown ? `The server found problems: ${[...new Set(Object.values(fields))].join(' ')}` : errorText(err))
      toast.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const text = (k: keyof NewValues, label: string, o: { hint?: string; required?: boolean; span?: boolean } & React.ComponentProps<'input'> = {}) => {
    const { hint, required, span, ...rest } = o
    const id = `new-${k}`
    return (
      <Field id={id} label={label} error={errors[k]} hint={hint} required={required} span={span}>
        <Input id={id} value={v[k]} onChange={(e) => set(k, e.target.value)} disabled={off} aria-invalid={Boolean(errors[k])} aria-describedby={errors[k] ? `${id}-err` : hint ? `${id}-hint` : undefined} {...rest} />
      </Field>
    )
  }
  const select = (k: keyof NewValues, label: string, options: { value: string; label: string }[], hint?: string) => (
    <Field id={`new-${k}`} label={label} error={errors[k]} hint={hint}>
      <Select id={`new-${k}`} value={v[k]} onValueChange={(x) => set(k, x)} options={[{ value: '', label: 'Not set' }, ...options]} placeholder="Not set" ariaLabel={label} disabled={off} invalid={Boolean(errors[k])} />
    </Field>
  )
  const same = (xs: string[]) => xs.map((x) => ({ value: x, label: x }))
  const checks = (label: string, options: string[], chosen: string[], onChange: (next: string[]) => void, max = options.length) => (
    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label={label}>
      {options.map((l) => (
        <label key={l} className="inline-flex items-center gap-2 text-body-sm text-ink-700">
          <Checkbox checked={chosen.includes(l)} onCheckedChange={(x) => onChange(options.filter((y) => (y === l ? Boolean(x) : chosen.includes(y))))} disabled={off || (!chosen.includes(l) && chosen.length >= max)} />
          {l}
        </label>
      ))}
    </div>
  )
  const toggle = (k: 'modeVideo' | 'modeClinic' | 'freeFollowUp', label: string, hint: string) => (
    <label className="flex items-start justify-between gap-3 rounded-chip border border-ink-100 px-3 py-2.5">
      <span>
        <span className="block text-body-sm font-medium text-ink-800">{label}</span>
        <span className="block text-caption text-ink-400">{hint}</span>
      </span>
      <Switch checked={v[k] === '1'} onCheckedChange={(x) => set(k, on(x))} disabled={off} aria-label={label} />
    </label>
  )
  const specialtyNames = specialties.data?.map((s) => s.name) ?? SPECIALTIES.map((s) => s.name)

  return (
    <form onSubmit={submit} noValidate>
      <Link href={home} onClick={leave} className="mb-2 inline-flex items-center gap-1 text-body-sm text-ink-500 hover:text-ink-800"><ArrowLeft className="size-4" />{forHospital ? 'Applications' : 'All doctors'}</Link>
      <PageHeader title="Add a doctor" description="Creates their account with all their registration details. Name and mobile are enough to start; the doctor can add the rest in the app." />
      {readOnly ? <p className="mb-4 flex items-center gap-2 rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600"><Lock className="size-4" />{forHospital ? 'Adding doctors needs the Hospital permission.' : 'Adding doctors needs the Doctors edit permission.'}</p> : null}
      {general ? <p role="alert" className="mb-4 rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">{general}</p> : null}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <Panel title="Doctor">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {text('name', 'Full name', { required: true, maxLength: 120, placeholder: 'Dr. Ananya Rao' })}
              {select('gender', 'Gender', GENDERS)}
              {text('mobile', 'Mobile', { required: true, type: 'tel', inputMode: 'tel', maxLength: 14, className: 'tnum', hint: 'They sign in with this number.' })}
              {text('email', 'Email', { type: 'email', maxLength: 191, placeholder: 'Optional' })}
            </div>
          </Panel>
          <Panel title="Medical registration" description="The reviewer checks these against the documents and the council register.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {text('regNo', 'Registration number', { maxLength: 30, placeholder: 'TSMC/FMR/12345', className: 'uppercase' })}
              {select('council', 'State medical council', same(councils.data ?? []), councils.error ? `Couldn’t load the councils: ${councils.error}` : undefined)}
              {select('specialty', 'Primary specialty', same(specialtyNames))}
              {text('subSpecialty', 'Sub-specialty', { maxLength: 80, placeholder: 'Optional' })}
              {text('qualification', 'Qualification summary', { maxLength: 160, placeholder: 'MBBS, MD (General Medicine)' })}
              {text('experience', 'Experience (years)', { inputMode: 'numeric', maxLength: 2, className: 'tnum' })}
              {v.specialty ? (
                <Field id="new-more" label="Other specialties" error={errors.more} hint="Up to 4. Patients find the doctor under each." span>
                  {checks('Other specialties', specialtyNames.filter((s) => s !== v.specialty), more.filter((s) => s !== v.specialty), (x) => { setMore(x); clear('more') }, 4)}
                </Field>
              ) : null}
            </div>
          </Panel>
          <Panel title="Qualifications" description="At least one is needed for verification.">
            <QualificationRows rows={quals} errors={errors} disabled={off} onEdit={(i, k, value) => { setQuals((r) => r.map((x, j) => (j === i ? { ...x, [k]: value } : x))); clear(`${i}.${k}`) }} onRemove={(i) => { setQuals((r) => r.filter((_, j) => j !== i)); setErrors({}) }} />
            {!readOnly ? <Button type="button" variant="secondary" className="mt-3" disabled={busy || quals.length >= 10} onClick={() => setQuals((r) => [...r, EMPTY_QUAL])}><Plus />Add qualification</Button> : null}
          </Panel>
          <Panel title="Documents" description="PDF or photo. All four are normally needed for verification; the photograph is also what patients see.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {DOCUMENTS.map((d) => (
                <Field key={d.type} id={`new-${d.type}`} label={d.label} error={errors[d.type]}>
                  <Input
                    id={`new-${d.type}`}
                    type="file"
                    className="py-1.5"
                    accept={d.type === 'photo' ? 'image/jpeg,image/png' : 'application/pdf,image/jpeg,image/png'}
                    onChange={(e) => { const file = e.target.files?.[0]; setDocs((x) => ({ ...x, [d.type]: file })); clear(d.type) }}
                    disabled={off}
                    aria-invalid={Boolean(errors[d.type])}
                  />
                </Field>
              ))}
            </div>
          </Panel>
          <Panel title="Practice and clinic" description="Shown to patients once the doctor is approved.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {text('title', 'Title', { maxLength: 80, placeholder: 'e.g. Senior Consultant' })}
              {forHospital ? null : text('hospital', 'Hospital', { maxLength: 160 })}
              {text('clinicName', 'Clinic name', { maxLength: 160 })}
              {text('clinicPhone', 'Clinic phone', { type: 'tel', inputMode: 'tel', maxLength: 16, className: 'tnum' })}
              {text('clinicAddress', 'Clinic address', { maxLength: 255, span: true })}
              {text('locality', 'Locality', { maxLength: 120 })}
              {select('city', 'City', same(CITIES.map((c) => c.city)))}
              {text('pincode', 'PIN code', { inputMode: 'numeric', maxLength: 6, className: 'tnum' })}
              <Field id="new-languages" label="Languages spoken" error={errors.languages} span>
                {checks('Languages spoken', LANGUAGES, langs, (x) => set('languages', x.join('|')))}
              </Field>
              <Field id="new-about" label="About" error={errors.about} hint={`${600 - v.about.length} characters left`} span>
                <Textarea id="new-about" value={v.about} onChange={(e) => set('about', e.target.value)} rows={4} maxLength={600} disabled={off} aria-invalid={Boolean(errors.about)} />
              </Field>
            </div>
          </Panel>
          <Panel title="Consultation types and fees" description="At least one is needed for verification.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {toggle('modeVideo', 'Video consultations', 'Online, from the app')}
              {toggle('modeClinic', 'Clinic visits', 'In person at the clinic address')}
              {v.modeVideo ? text('video', 'Video fee (₹)', { required: true, inputMode: 'decimal', className: 'tnum' }) : null}
              {v.modeClinic ? text('clinic', 'Clinic fee (₹)', { required: true, inputMode: 'decimal', className: 'tnum' }) : null}
              <div className="sm:col-span-2">{toggle('freeFollowUp', 'Free follow-up', 'Patients get one free follow-up after a consultation')}</div>
            </div>
          </Panel>
        </div>
        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          <Panel title="What happens next">
            <ol className="list-decimal space-y-1.5 pl-4 text-body-sm text-ink-600">
              <li>With everything filled in, the application goes straight to {forHospital ? 'KDC+ for verification' : <>the <Link className="text-brand-700 underline" href="/doctors/verification" onClick={leave}>verification queue</Link></>}. Otherwise it’s saved as a draft and the doctor adds the rest in the app.</li>
              <li>The doctor opens the KDC+ Doctor app and sets a password with “Forgot password”.</li>
              <li>Once approved, they set their schedule and patients can book them.</li>
            </ol>
          </Panel>
        </aside>
      </div>
      {!readOnly ? <SaveBar dirty={dirty} busy={busy} label="Add doctor" onCancel={() => { if (leave()) router.push(home) }} /> : null}
    </form>
  )
}
