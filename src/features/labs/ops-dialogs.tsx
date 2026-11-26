'use client'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Label, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { ApiError } from '@/lib/api/errors'
import { rupee } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { dropPreview, rejectSample, rescheduleBooking, type BookingDetail, type Reasons } from '@/services/portal/labs'
import { FieldMsg, SlotPicker } from './shared'

type Errors = Record<string, string | undefined>
const fieldsOf = (e: unknown): Errors => (e instanceof ApiError ? Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [k, v[0]])) : {})

/** Reschedule (any time before the sample is collected): a window with capacity, a reason; the agent is withdrawn. */
export function RescheduleDialog({ open, onOpenChange, booking, reasons, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; booking: BookingDetail; reasons: Reasons | null; onDone: (b: BookingDetail) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <RescheduleBody booking={booking} reasons={reasons} onClose={() => onOpenChange(false)} onDone={onDone} /> : null}
    </Dialog>
  )
}

function RescheduleBody({ booking, reasons, onClose, onDone }: { booking: BookingDetail; reasons: Reasons | null; onClose: () => void; onDone: (b: BookingDetail) => void }) {
  const [slotStart, setSlot] = useState('')
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)

  async function submit() {
    const e: Errors = { slotStart: slotStart ? undefined : 'Choose the new window.', reason: reason ? undefined : 'Choose a reason.' }
    setErrors(e)
    if (Object.values(e).some(Boolean)) return
    setBusy(true)
    try {
      onDone(await act(() => rescheduleBooking(booking.code, { slotStart, reason, note: note.trim() || undefined }), 'Booking rescheduled'))
      onClose()
    } catch (err) {
      setErrors(fieldsOf(err))
      setBusy(false)
    }
  }

  return (
    <DialogContent title={`Reschedule ${booking.code}`} description={`Now ${booking.slot.date}, ${booking.slot.window}${booking.agent ? `. ${booking.agent.name} is withdrawn and the patient is told.` : '. The patient is told.'}`} className="max-w-lg">
      <DialogBody>
        <div className="space-y-3 pb-2">
          {booking.lab ? <SlotPicker lab={booking.lab.code} method={booking.method} value={slotStart} onChange={setSlot} error={errors.slotStart} /> : null}
          <div>
            <Label htmlFor="rs-reason">Reason<span className="text-critical-600"> *</span></Label>
            <Select id="rs-reason" value={reason} onValueChange={setReason} options={reasons?.reschedule ?? []} placeholder="Select a reason" invalid={Boolean(errors.reason)} ariaLabel="Reason" />
            <FieldMsg error={errors.reason} />
          </div>
          <div>
            <Label htmlFor="rs-note">Note</Label>
            <Textarea id="rs-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} />
            <FieldMsg error={errors.note} />
          </div>
          {booking.rescheduleCount ? <p className="text-caption text-ink-400">Rescheduled {booking.rescheduleCount} time{booking.rescheduleCount === 1 ? '' : 's'} before.</p> : null}
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Reschedule'}</Button>
      </DialogFooter>
    </DialogContent>
  )
}

type RejectAction = 'recollect' | 'drop_person' | 'cancel_booking'
const ACTIONS: { value: RejectAction; label: string; body: string }[] = [
  { value: 'recollect', label: 'Collect again', body: 'Pick a new window; the booking goes back to scheduled for an agent. No new charge.' },
  { value: 'drop_person', label: 'Drop this person', body: 'Their tests come off the booking with a partial refund. The others carry on.' },
  { value: 'cancel_booking', label: 'Cancel the booking', body: 'Everyone’s tests are cancelled and what was paid is refunded.' },
]

/** Reject one person's samples, then collect again, drop the person, or cancel the booking. */
export function RejectSampleDialog({ open, onOpenChange, booking, reasons, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; booking: BookingDetail; reasons: Reasons | null; onDone: (b: BookingDetail) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <RejectBody booking={booking} reasons={reasons} onClose={() => onOpenChange(false)} onDone={onDone} /> : null}
    </Dialog>
  )
}

function RejectBody({ booking, reasons, onClose, onDone }: { booking: BookingDetail; reasons: Reasons | null; onClose: () => void; onDone: (b: BookingDetail) => void }) {
  const eligible = booking.people.filter((p) => !p.dropped && p.report?.status !== 'ready' && p.samples.some((s) => s.status === 'collected'))
  const others = booking.people.filter((p) => !p.dropped)
  const [personId, setPersonId] = useState(eligible[0]?.id ?? 0)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [action, setAction] = useState<RejectAction>('recollect')
  const [slotStart, setSlot] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  const person = eligible.find((p) => p.id === personId)
  const preview = person ? dropPreview(booking, person) : null
  const canDrop = others.length > 1

  async function submit() {
    const e: Errors = {
      bookingPatientId: person ? undefined : 'Choose whose sample is rejected.',
      reason: reason ? undefined : 'Choose a reason.',
      slotStart: action === 'recollect' && !slotStart ? 'Choose when to collect again.' : undefined,
    }
    setErrors(e)
    if (Object.values(e).some(Boolean)) return
    setBusy(true)
    const done = action === 'recollect' ? 'Sample rejected; recollection scheduled' : action === 'drop_person' ? 'Sample rejected; person taken off the booking' : 'Sample rejected; booking cancelled'
    try {
      onDone(await act(() => rejectSample(booking.code, { bookingPatientId: personId, reason, note: note.trim() || undefined, action, ...(action === 'recollect' ? { slotStart } : {}) }), done))
      onClose()
    } catch (err) {
      setErrors(fieldsOf(err))
      setBusy(false)
    }
  }

  return (
    <DialogContent title="Reject sample" description={booking.code} className="max-w-lg">
      <DialogBody>
        <div className="space-y-3 pb-2">
          <div>
            <Label htmlFor="rj-person">Person<span className="text-critical-600"> *</span></Label>
            <Select id="rj-person" value={personId ? String(personId) : ''} onValueChange={(v) => setPersonId(Number(v))} options={eligible.map((p) => ({ value: String(p.id), label: `${p.name ?? 'Patient'} — ${p.samples.filter((s) => s.status === 'collected').map((s) => `${s.tubeType} ${s.barcode}`).join(', ')}` }))} placeholder="Choose the person" invalid={Boolean(errors.bookingPatientId)} ariaLabel="Person" />
            <FieldMsg error={errors.bookingPatientId} />
          </div>
          <div>
            <Label htmlFor="rj-reason">Why the sample can’t be used<span className="text-critical-600"> *</span></Label>
            <Select id="rj-reason" value={reason} onValueChange={setReason} options={reasons?.sampleRejection ?? []} placeholder="Select a reason" invalid={Boolean(errors.reason)} ariaLabel="Rejection reason" />
            <FieldMsg error={errors.reason} />
          </div>
          <fieldset>
            <legend className="mb-1 text-caption font-medium text-ink-600">Then</legend>
            <div className="space-y-1.5" role="radiogroup">
              {ACTIONS.map((a) => {
                const disabled = a.value === 'drop_person' && !canDrop
                return (
                  <button key={a.value} type="button" role="radio" aria-checked={action === a.value} disabled={disabled} onClick={() => setAction(a.value)} className={cn('w-full rounded-chip px-3 py-2 text-left ring-1 ring-inset disabled:opacity-50', action === a.value ? 'bg-brand-50 ring-2 ring-brand-600' : 'ring-ink-100 hover:bg-ink-50')}>
                    <span className="block text-body-sm font-medium text-ink-800">{a.label}</span>
                    <span className="block text-caption text-ink-500">{disabled ? 'Only one person is on the booking: cancel it instead.' : a.body}</span>
                  </button>
                )
              })}
            </div>
            <FieldMsg error={errors.action} />
          </fieldset>
          {action === 'recollect' && booking.lab ? <SlotPicker lab={booking.lab.code} method={booking.method} value={slotStart} onChange={setSlot} error={errors.slotStart} label="Collect again on" /> : null}
          {action === 'drop_person' && preview ? (
            <div className="rounded-chip bg-ink-50/70 px-3 py-2 text-body-sm" role="status">
              <div className="flex justify-between"><span className="text-ink-500">Their share (after discounts)</span><span className="tnum font-medium text-ink-800">{rupee(preview.share)}</span></div>
              <div className="flex justify-between"><span className="text-ink-500">Refund</span><span className="tnum font-semibold text-ink-900">{rupee(preview.refund)}</span></div>
              <p className="mt-1 text-caption text-ink-500">{preview.note} The home-collection fee isn’t refunded. Estimate: the server works out the final amount.</p>
            </div>
          ) : null}
          {action === 'cancel_booking' ? <p className="rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">The whole booking is cancelled (reason: sample issue). Unpublished reports are removed; published ones stay.</p> : null}
          <div>
            <Label htmlFor="rj-note">Note</Label>
            <Textarea id="rj-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} />
            <FieldMsg error={errors.note} />
          </div>
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant={action === 'recollect' ? 'primary' : 'destructive'} onClick={submit} disabled={busy || !eligible.length}>{busy ? 'Saving…' : ACTIONS.find((a) => a.value === action)!.label}</Button>
      </DialogFooter>
    </DialogContent>
  )
}
