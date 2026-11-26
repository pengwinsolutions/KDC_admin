'use client'
/** Move an appointment to another open slot with the same doctor (POST /patient/appointments/:code/reschedule). No extra charge. */
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { CalendarClock, ChevronLeft, ChevronRight, Info } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { ErrorState } from '@/components/data/primitives'
import { errorText } from '@/lib/api/errors'
import { Avatar, CardSkeleton, FlowLayout, PageHeader, Section, SummaryCard } from '../ui/premium'
import { MAX_PATIENT_RESCHEDULES, getAvailability, getConsultAppointment, getSlots, patientReschedules, photoSrc, rescheduleAppointment } from '@/services/portal/patient-consult'
import { DateSkeleton, DateStrip, SlotGrid, SlotSkeleton, addDays, clock, consultMinutes, longDate, modeOf, shortDate, todayIst, useCareRules, useLoad, MODE } from './shared'
import { NotFound, minutesUntil } from './appointment-ui'

const WINDOW = 14

export function RescheduleScreen({ code }: { code: string }) {
  const router = useRouter()
  const rules = useCareRules()
  const appt = useLoad(() => getConsultAppointment(code), code)
  const a = appt.data
  const doctorCode = a?.doctor?.code ?? ''
  const mode = a ? modeOf(a.mode) : 'video'
  const today = todayIst()
  const [start, setStart] = useState(today)
  const [date, setDate] = useState<string | null>(null)
  const [time, setTime] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const movable = a?.canReschedule ?? false
  const avail = useLoad(() => (doctorCode && movable ? getAvailability(doctorCode, mode, start, WINDOW) : Promise.resolve(null)), `${doctorCode}-${mode}-${start}-${movable}`)
  const slots = useLoad(() => (doctorCode && date ? getSlots(doctorCode, mode, date) : Promise.resolve(null)), `${doctorCode}-${mode}-${date}`)
  const open = Boolean(time && slots.data?.slots.some((s) => s.time === time && s.available && !(date === a?.date && s.time === a?.time)))

  if (appt.status === 404) return <NotFound what="Appointment" back={{ href: '/my/appointments', label: 'All appointments' }} />
  if (appt.error) return <div className="rounded-card bg-white shadow-tile"><ErrorState message={appt.error} onRetry={appt.reload} /></div>
  if (!a) return <FlowLayout summary={<CardSkeleton rows={4} />}><CardSkeleton rows={6} /></FlowLayout>
  const back = `/my/appointments/${encodeURIComponent(a.code)}`

  if (!a.canReschedule) {
    // Say why, by the server's rules (patient-appointments.service reschedule()).
    const moved = patientReschedules(a)
    const why =
      a.status === 'cancelled'
        ? 'This appointment was cancelled, so there’s nothing to move. Book a new time with the doctor instead.'
        : a.status === 'completed'
          ? 'This consultation has already taken place.'
          : a.status === 'no_show'
            ? 'This consultation was missed, so it can’t be moved.'
            : a.status === 'pending_payment'
              ? 'This booking isn’t paid for yet. Pay for it, or cancel it and book another time.'
              : minutesUntil(a) <= 0 || a.status !== 'confirmed'
                ? 'This appointment has already started, so it can no longer be moved.'
                : moved >= MAX_PATIENT_RESCHEDULES
                  ? `You’ve already moved this appointment ${MAX_PATIENT_RESCHEDULES} times, the most allowed. To change it again, cancel it (from the appointment page) and book a new time.`
                  : 'This appointment can’t be rescheduled any more. You can still cancel it from the appointment page.'
    const live = a.status === 'confirmed' && minutesUntil(a) > 0
    return (
      <div>
        <PageHeader back={{ href: back, label: 'Appointment' }} title="Reschedule" />
        <Section>
          <p className="text-body-sm text-ink-600">{why}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button asChild variant="secondary"><a href={back}>Back to appointment</a></Button>
            {!live && a.doctor ? <Button asChild><a href={`/my/doctors/${encodeURIComponent(a.doctor.code)}`}>Book again</a></Button> : null}
          </div>
        </Section>
      </div>
    )
  }

  const move = async () => {
    if (!date || !time) return
    setBusy(true)
    try {
      await rescheduleAppointment(a.code, date, time)
      toast.success('Appointment rescheduled', { description: `${shortDate(date)} · ${clock(time)}` })
      router.push(back)
    } catch (e) {
      setConfirming(false)
      toast.error(errorText(e) || 'We could not reschedule. Please try again.')
      slots.reload()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader back={{ href: back, label: 'Appointment' }} title="Reschedule appointment" subtitle={`Currently ${longDate(a.date)} at ${clock(a.time)}`} />
      <FlowLayout
        summary={
          <SummaryCard
            title="New time"
            lead={
              <div className="flex items-center gap-3">
                <Avatar name={a.doctor?.name ?? 'Doctor'} src={photoSrc(a.doctor?.photoUrl)} size={44} />
                <div className="min-w-0">
                  <p className="truncate font-display font-bold text-ink-900">{a.doctor?.name}</p>
                  <p className="truncate text-body-sm text-ink-500">{MODE[mode].verb} · {consultMinutes(mode)} min</p>
                </div>
              </div>
            }
            rows={[
              { label: 'Current', value: `${shortDate(a.date)} · ${clock(a.time)}`, tone: 'muted' },
              { label: 'New', value: date && time ? `${shortDate(date)} · ${clock(time)}` : 'Select a time' },
              { label: 'Extra charge', value: 'None', tone: 'saving' },
            ]}
            action={
              <Button size="lg" className="w-full shadow-cta" disabled={!open} onClick={() => setConfirming(true)}>
                <CalendarClock />
                Reschedule
              </Button>
            }
            note={`You can cancel for free until ${rules.freeCancelMinutes} minutes before the new time.`}
          />
        }
      >
        <Section
          title="Select date"
          action={
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon-sm" aria-label="Earlier dates" disabled={start <= today} onClick={() => setStart(addDays(start, -WINDOW) < today ? today : addDays(start, -WINDOW))}><ChevronLeft /></Button>
              <Button variant="ghost" size="icon-sm" aria-label="Later dates" disabled={addDays(start, WINDOW) > addDays(today, rules.bookingHorizonDays)} onClick={() => setStart(addDays(start, WINDOW))}><ChevronRight /></Button>
            </div>
          }
        >
          {avail.error ? <p className="text-body-sm text-critical-700">{avail.error}</p> : !avail.data ? <DateSkeleton n={WINDOW} /> : <DateStrip days={avail.data.days.filter((x) => x.date <= addDays(today, rules.bookingHorizonDays))} value={date} onChange={(d) => { setDate(d); setTime(null) }} />}
        </Section>
        {date ? (
          <Section title="Select time" description={longDate(date)}>
            {slots.error ? (
              <ErrorState message={slots.error} onRetry={slots.reload} />
            ) : !slots.data ? (
              <SlotSkeleton />
            ) : !slots.data.slots.some((s) => s.available) ? (
              <p className="flex items-start gap-3 rounded-tile bg-caution-50 px-4 py-3 text-body-sm text-caution-800"><Info className="mt-0.5 size-4 shrink-0" aria-hidden /><span><strong>No open slots on this day.</strong> Pick another date to see the doctor’s open times.</span></p>
            ) : (
              <SlotGrid slots={slots.data.slots} value={time} onChange={setTime} />
            )}
          </Section>
        ) : null}
      </FlowLayout>
      <Dialog open={confirming} onOpenChange={(v) => !busy && setConfirming(v)}>
        <DialogContent title="Reschedule this appointment?">
          <DialogBody>
            <p className="text-body-sm text-ink-600">{date && time ? `It will move to ${longDate(date)} at ${clock(time)}. There is no extra charge.` : ''}</p>
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" disabled={busy} onClick={() => setConfirming(false)}>Keep current time</Button>
            <Button disabled={busy} onClick={move} aria-busy={busy}>{busy ? 'Rescheduling…' : 'Yes, reschedule'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
