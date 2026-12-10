'use client'
import { useState } from 'react'
import { toast } from 'sonner'
import { PauseCircle, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { errorText } from '@/lib/api/errors'
import { GSTIN_INVALID, GSTIN_STRICT, INDIAN_STATES } from '@/lib/india'
import { cn } from '@/lib/utils'
import { CHANGE_FIELD_LABEL, pauseOrders, requestChange, uploadPharmacyDocument, type ChangeField, type StoreProfile } from '@/services/portal/settings'
import { addDays, Callout, FieldError, fieldErrors, FilePicker, todayIso } from './shared'

/* ---------------------------------------------------------------- pause */

const REASONS = ['Stock taking', 'Staff shortage', 'Power or system outage', 'Store renovation', 'Festival or family event']
type Until = 'resume' | '2h' | 'today' | 'custom'
const UNTIL_LABEL: Record<Until, string> = { resume: 'Until I resume', '2h': 'For 2 hours', today: 'Until the end of today', custom: 'Until a date and time' }

/** IST instant from a date + time input. */
const istInstant = (d: string, t: string) => new Date(`${d}T${t}:00+05:30`)

export function PauseDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: (p: StoreProfile) => void }) {
  const [reason, setReason] = useState('')
  const [until, setUntil] = useState<Until>('resume')
  const [day, setDay] = useState(todayIso())
  const [at, setAt] = useState('18:00')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const untilIso = (): string | undefined | null => {
    if (until === 'resume') return undefined
    if (until === '2h') return new Date(Date.now() + 2 * 3600_000).toISOString()
    if (until === 'today') return istInstant(todayIso(), '23:59').toISOString()
    const d = istInstant(day, at)
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }

  const submit = async () => {
    const e: Record<string, string> = {}
    const r = reason.trim()
    if (r.length < 3) e.reason = 'Say why, in a few words (at least 3 characters).'
    const u = untilIso()
    if (u === null) e.until = 'Choose a date and time.'
    else if (u && new Date(u).getTime() <= Date.now()) e.until = 'Choose a time in the future.'
    else if (u && new Date(u).getTime() > Date.now() + 30 * 86_400_000) e.until = 'A pause can last up to 30 days.'
    setErrors(e)
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      const p = await pauseOrders(r, u ?? undefined)
      toast.success('New orders paused')
      onDone(p)
      onOpenChange(false)
      setReason('')
      setUntil('resume')
    } catch (err) {
      const f = fieldErrors(err)
      setErrors(f)
      if (!Object.keys(f).length) toast.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Pause new orders" description="KDC+ won’t assign your store new orders while it’s paused. Orders you already have carry on as usual.">
        <DialogBody className="space-y-4">
          <div>
            <Label htmlFor="pause-reason">Reason <span className="text-critical-600">*</span></Label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {REASONS.map((x) => (
                <button key={x} type="button" onClick={() => setReason(x)} className={cn('rounded-chip px-2.5 py-1 text-caption font-medium ring-1 ring-inset transition-colors', reason === x ? 'bg-brand-50 text-brand-700 ring-brand-200' : 'bg-white text-ink-600 ring-ink-100 hover:bg-ink-50')}>
                  {x}
                </button>
              ))}
            </div>
            <Input id="pause-reason" value={reason} onChange={(e) => setReason(e.target.value.slice(0, 200))} placeholder="Shown to KDC+ operations" aria-invalid={Boolean(errors.reason)} />
            <FieldError>{errors.reason}</FieldError>
          </div>
          <fieldset>
            <legend className="mb-1 text-caption font-medium text-ink-600">How long</legend>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {(Object.keys(UNTIL_LABEL) as Until[]).map((k) => (
                <label key={k} className={cn('flex cursor-pointer items-center gap-2 rounded-chip px-3 py-2 text-body-sm ring-1 ring-inset', until === k ? 'bg-brand-50 text-brand-800 ring-brand-200' : 'ring-ink-100 hover:bg-ink-50')}>
                  <input type="radio" name="pause-until" value={k} checked={until === k} onChange={() => setUntil(k)} className="accent-brand-600" />
                  {UNTIL_LABEL[k]}
                </label>
              ))}
            </div>
            {until === 'custom' ? (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="pause-day">Date</Label>
                  <Input id="pause-day" type="date" value={day} min={todayIso()} max={addDays(todayIso(), 30)} onChange={(e) => setDay(e.target.value)} className="tnum" />
                </div>
                <div>
                  <Label htmlFor="pause-at">Time</Label>
                  <Input id="pause-at" type="time" value={at} onChange={(e) => setAt(e.target.value)} className="tnum" />
                </div>
              </div>
            ) : null}
            <FieldError>{errors.until}</FieldError>
            <p className="mt-1 text-caption text-ink-400">{until === 'resume' ? 'Orders stay paused until someone presses Resume.' : 'Orders resume by themselves then; you can resume earlier.'}</p>
          </fieldset>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="destructive" onClick={() => void submit()} disabled={busy}>
            <PauseCircle />
            {busy ? 'Pausing…' : 'Pause new orders'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ---------------------------------------------------------------- change request */

type Values = Record<string, string>

const FIELDS: Record<ChangeField, { name: string; label: string; placeholder?: string; full?: boolean; upper?: boolean }[]> = {
  legal_name: [{ name: 'legalName', label: 'Legal name', full: true, placeholder: 'As on the drug licence' }],
  licence_no: [{ name: 'licenceNo', label: 'Drug licence number', full: true, upper: true, placeholder: 'e.g. TS/HYD/20B-12345' }],
  gstin: [{ name: 'gstin', label: 'GSTIN', full: true, upper: true, placeholder: '15 letters and digits' }],
  pharmacist: [
    { name: 'pharmacistName', label: 'Pharmacist’s name' },
    { name: 'pharmacistRegNo', label: 'Registration number', upper: true },
  ],
  address: [
    { name: 'addressLine', label: 'Address line', full: true },
    { name: 'locality', label: 'Locality' },
    { name: 'city', label: 'City' },
    { name: 'pincode', label: 'Pincode' },
    { name: 'state', label: 'State' },
  ],
}

const HINT: Record<ChangeField, string> = {
  legal_name: 'Attach the certificate of incorporation, partnership deed or licence showing the new name.',
  licence_no: 'Attach the drug licence with the new number.',
  gstin: 'Attach the GST registration certificate.',
  pharmacist: 'Attach the pharmacist’s registration certificate.',
  address: 'Attach the licence or a utility bill for the new address.',
}

/** The current values of a field, from the profile. */
export function currentValues(p: StoreProfile, field: ChangeField): Values {
  const l = p.legal
  if (field === 'legal_name') return { legalName: l.legalName ?? '' }
  if (field === 'licence_no') return { licenceNo: l.licenceNo ?? '' }
  if (field === 'gstin') return { gstin: l.gstin ?? '' }
  if (field === 'pharmacist') return { pharmacistName: l.pharmacistName ?? '', pharmacistRegNo: l.pharmacistRegNo ?? '' }
  return { addressLine: l.address.addressLine ?? '', locality: l.address.locality ?? '', city: l.address.city ?? '', pincode: l.address.pincode ?? '', state: l.address.state ?? '' }
}

function check(field: ChangeField, v: Values): Record<string, string> {
  const e: Record<string, string> = {}
  for (const f of FIELDS[field]) if (!v[f.name]?.trim()) e[f.name] = `Enter the ${f.label.toLowerCase()}.`
  if (v.gstin && !GSTIN_STRICT.test(v.gstin.trim().toUpperCase())) e.gstin = GSTIN_INVALID
  if (v.pincode && !/^[1-9][0-9]{5}$/.test(v.pincode.trim())) e.pincode = 'A pincode is 6 digits.'
  if (v.licenceNo && v.licenceNo.trim().length < 5) e.licenceNo = 'At least 5 characters.'
  return e
}

export function ChangeRequestDialog({ profile, field, onClose, onDone }: { profile: StoreProfile; field: ChangeField | null; onClose: () => void; onDone: () => void }) {
  return (
    <Dialog open={field !== null} onOpenChange={(o) => !o && onClose()}>
      {field ? <ChangeRequestForm key={field} profile={profile} field={field} onClose={onClose} onDone={onDone} /> : null}
    </Dialog>
  )
}

function ChangeRequestForm({ profile, field, onClose, onDone }: { profile: StoreProfile; field: ChangeField; onClose: () => void; onDone: () => void }) {
  const was = currentValues(profile, field)
  const [values, setValues] = useState<Values>(was)
  const [note, setNote] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<null | 'upload' | 'send'>(null)
  const set = (k: string, v: string) => setValues((x) => ({ ...x, [k]: v }))

  const submit = async () => {
    const clean = Object.fromEntries(FIELDS[field].map((f) => [f.name, f.upper ? values[f.name].trim().toUpperCase() : values[f.name].trim()]))
    const e = check(field, clean)
    if (!Object.keys(e).length && FIELDS[field].every((f) => clean[f.name] === (f.upper ? was[f.name].toUpperCase() : was[f.name]))) e._ = 'Nothing has changed: edit the details you want KDC+ to update.'
    setErrors(e)
    if (Object.keys(e).length) return
    try {
      let documentFileId: number | undefined
      if (file) {
        setBusy('upload')
        documentFileId = (await uploadPharmacyDocument(file)).id
      }
      setBusy('send')
      await requestChange({ field, ...clean, ...(documentFileId ? { documentFileId } : {}), ...(note.trim() ? { note: note.trim() } : {}) })
      toast.success('Sent to KDC+ for approval')
      onDone()
      onClose()
    } catch (err) {
      const f = fieldErrors(err)
      setErrors(Object.keys(f).length ? f : { _: errorText(err) })
    } finally {
      setBusy(null)
    }
  }

  return (
    <DialogContent title={`Request a change: ${CHANGE_FIELD_LABEL[field]}`} description="Legal details are changed by KDC+ after checking your documents. You’ll be notified when it’s decided." className="max-w-xl">
      <DialogBody className="space-y-4">
        {errors._ ? <Callout tone="danger">{errors._}</Callout> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          {FIELDS[field].map((f) => (
            <div key={f.name} className={f.full ? 'sm:col-span-2' : undefined}>
              <Label htmlFor={`cr-${f.name}`}>{f.label} <span className="text-critical-600">*</span></Label>
              {f.name === 'state' ? (
                <Select id={`cr-${f.name}`} value={values.state} onValueChange={(v) => set('state', v)} options={INDIAN_STATES.map((s) => ({ value: s, label: s }))} placeholder="Choose a state" invalid={Boolean(errors.state)} />
              ) : (
                <Input id={`cr-${f.name}`} value={values[f.name]} onChange={(e) => set(f.name, f.upper ? e.target.value.toUpperCase() : e.target.value)} placeholder={f.placeholder} aria-invalid={Boolean(errors[f.name])} inputMode={f.name === 'pincode' ? 'numeric' : undefined} maxLength={f.name === 'pincode' ? 6 : f.name === 'gstin' ? 15 : 200} className={f.upper || f.name === 'pincode' ? 'tnum' : undefined} />
              )}
              <FieldError>{errors[f.name]}</FieldError>
              {was[f.name] ? <p className="mt-0.5 truncate text-caption text-ink-400">Now: {was[f.name]}</p> : null}
            </div>
          ))}
        </div>
        <FilePicker id="cr-file" label="Supporting document" file={file} onChange={setFile} error={errors.documentFileId} hint={HINT[field]} />
        <div>
          <Label htmlFor="cr-note">Note for KDC+</Label>
          <Textarea id="cr-note" value={note} onChange={(e) => setNote(e.target.value.slice(0, 255))} placeholder="Optional: why it’s changing" />
          <FieldError>{errors.note}</FieldError>
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={() => void submit()} disabled={busy !== null}>
          <Send />
          {busy === 'upload' ? 'Uploading…' : busy === 'send' ? 'Sending…' : 'Send to KDC+'}
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}
