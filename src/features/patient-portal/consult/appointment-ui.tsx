'use client'
/** Appointment pieces the list, detail and call screens share. */
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ArrowRight, CalendarCheck, CalendarDays, CalendarPlus, Check, ChevronRight, SearchX, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { errorText } from '@/lib/api/errors'
import { dateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { newIdempotencyKey, payFor } from '../checkout'
import { Avatar, Badge, EmptyState, rupees, type Tone } from '../ui/premium'
import { NO_SHOW_AFTER_MINUTES, cancelAppointment, listOpenHolds, photoSrc, type CareRules, type ConsultAppointment } from '@/services/portal/patient-consult'
import { pendingKey } from './pending-reports'
import { VisitReports } from './visit-reports'
import { MODE, clock, modeOf, shortDate, slotLabel, todayIst, useLoad } from './shared'

const STATUS: Record<string, { label: string; tone: Tone }> = {
  pending_payment: { label: 'Awaiting payment', tone: 'caution' },
  requested: { label: 'Confirmed', tone: 'vital' },
  confirmed: { label: 'Confirmed', tone: 'vital' },
  waiting: { label: 'In progress', tone: 'brand' },
  in_progress: { label: 'In progress', tone: 'brand' },
  completed: { label: 'Completed', tone: 'vital' },
  cancelled: { label: 'Cancelled', tone: 'ink' },
  no_show: { label: 'Missed', tone: 'ink' },
}

export function ApptBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, tone: 'ink' as Tone }
  return <Badge tone={s.tone} dot>{s.label}</Badge>
}

/** Still to come. A visit whose call ended while the doctor writes the notes is over for the patient (as the server's scopes say). */
export const isUpcoming = (a: Pick<ConsultAppointment, 'status' | 'awaitingNotes'>) => !a.awaitingNotes && ['requested', 'confirmed', 'waiting', 'in_progress'].includes(a.status)
/** The status the patient sees: a call that ended reads Completed while the prescription is prepared. */
export const apptStatus = (a: Pick<ConsultAppointment, 'status' | 'awaitingNotes'>) => (a.awaitingNotes ? 'completed' : a.status)
/** The doctor is running the call right now: the patient can rejoin it. */
export const callLive = (a: Pick<ConsultAppointment, 'status' | 'awaitingNotes'>) => a.status === 'in_progress' && !a.awaitingNotes
/** An unpaid hold the patient can still pay for (the server releases it at holdExpiresAt). */
export const holdOpen = (a: Pick<ConsultAppointment, 'status' | 'holdExpiresAt'>, now = Date.now()) => a.status === 'pending_payment' && (!a.holdExpiresAt || Date.parse(a.holdExpiresAt) > now)
export const minutesUntil = (a: Pick<ConsultAppointment, 'startsAt'>) => Math.round((new Date(a.startsAt).getTime() - Date.now()) / 60_000)

/** "Thu, 26 Nov · 10:45 AM" (or "Today, 10:45 AM"). */
export const apptWhen = (a: Pick<ConsultAppointment, 'date' | 'time'>) => (a.date === todayIst() ? slotLabel(a.date, a.time) : `${shortDate(a.date)} · ${clock(a.time)}`)

export const forLabel = (m: ConsultAppointment['member']) => (!m ? '' : m.relation === 'self' ? `${m.name} (you)` : `${m.name} (${m.relation.charAt(0).toUpperCase()}${m.relation.slice(1)})`)

/**
 * Where an upcoming appointment stands in time, by the backend's rules: the waiting room opens
 * `waitingRoomOpensMinutes` before the start; the doctor (or KDC+) may mark it missed
 * NO_SHOW_AFTER_MINUTES after the start if the patient never came in; a video/audio patient
 * left waiting `doctorLateRefundMinutes` past the start is refunded automatically. A doctor running late
 * moves the start, but not when the room opens.
 */
export type Phase = 'scheduled' | 'soon' | 'open' | 'started' | 'late' | 'overdue' | 'doctor-late' | 'live' | 'done'

export function phaseOf(a: ConsultAppointment, rules: Pick<CareRules, 'waitingRoomOpensMinutes' | 'doctorLateRefundMinutes'>, now = Date.now()): Phase {
  if (!isUpcoming(a)) return 'done'
  if (a.status === 'in_progress') return 'live'
  const start = new Date(a.startsAt).getTime() + (a.lateMinutes ?? 0) * 60_000
  const end = new Date(a.endsAt).getTime() + (a.lateMinutes ?? 0) * 60_000
  const mins = (start - now) / 60_000
  if (a.status === 'waiting') return now - start >= rules.doctorLateRefundMinutes * 60_000 ? 'doctor-late' : 'live'
  if (now < new Date(a.startsAt).getTime() - rules.waitingRoomOpensMinutes * 60_000) return mins > 120 ? 'scheduled' : 'soon'
  if (mins > 0) return 'open'
  if (now >= end) return 'overdue'
  return -mins >= NO_SHOW_AFTER_MINUTES ? 'late' : 'started'
}

/** Minutes after the scheduled time when a patient left waiting is refunded: the server adds the doctor's "running late" minutes. */
export const refundAfterMinutes = (a: Pick<ConsultAppointment, 'lateMinutes'>, rules: Pick<CareRules, 'doctorLateRefundMinutes'>) => (a.lateMinutes ?? 0) + rules.doctorLateRefundMinutes

/** Whether the patient can still go into the waiting room (video and audio). */
export const canEnterRoom = (p: Phase) => p === 'open' || p === 'started' || p === 'late' || p === 'live' || p === 'doctor-late'

/** The headline the app shows on an appointment. */
export function statusHeadline(a: ConsultAppointment, rules?: Pick<CareRules, 'waitingRoomOpensMinutes' | 'doctorLateRefundMinutes'>): string {
  if (a.status === 'cancelled') return 'Appointment cancelled'
  if (a.status === 'no_show') return 'Missed consultation'
  if (a.status === 'completed' || a.awaitingNotes) return 'Consultation completed'
  if (a.status === 'pending_payment') {
    if (!holdOpen(a)) return 'Payment not completed: the slot was released'
    return a.holdExpiresAt ? `Payment pending — hold expires at ${dateTime(a.holdExpiresAt)}` : 'Payment pending'
  }
  const p = phaseOf(a, rules ?? { waitingRoomOpensMinutes: 10, doctorLateRefundMinutes: 15 })
  const clinic = modeOf(a.mode) === 'clinic'
  if (p === 'live') return a.status === 'waiting' ? 'You’re in the waiting room' : 'In progress'
  if (p === 'doctor-late') return 'The doctor hasn’t joined yet'
  if (p === 'overdue') return 'This appointment’s time has passed'
  if (p === 'late') return clinic ? 'Your visit time has started' : 'You haven’t joined yet'
  if (a.lateMinutes) return `The doctor is running ${a.lateMinutes} minutes late`
  if (p === 'started') return clinic ? 'Your visit time has started' : 'Starting now: join the waiting room'
  const mins = minutesUntil(a)
  return p === 'scheduled' ? 'Scheduled' : `Starting in ${mins} minute${mins === 1 ? '' : 's'}`
}

/** What the patient should know now, in plain words (null when nothing needs saying). */
export function phaseNote(a: ConsultAppointment, rules: Pick<CareRules, 'waitingRoomOpensMinutes' | 'doctorLateRefundMinutes'>): string | null {
  if (a.status === 'pending_payment') {
    return holdOpen(a)
      ? 'This slot is held for you but not booked yet. Pay to confirm it; if the hold expires, the slot is released and nothing is charged.'
      : 'Nothing was charged. Book again to pick a new time.'
  }
  const p = phaseOf(a, rules)
  const clinic = modeOf(a.mode) === 'clinic'
  if (p === 'overdue') {
    return clinic
      ? 'If you didn’t make it to the clinic, the doctor may mark this as missed. Missed consultations aren’t refunded. Contact support if something went wrong.'
      : 'You didn’t join the waiting room. The doctor may mark this as missed, and missed consultations aren’t refunded. Contact support if something went wrong.'
  }
  if (p === 'late') return clinic ? null : `Join now. From ${NO_SHOW_AFTER_MINUTES} minutes after the start the doctor can mark the consultation as missed, which isn’t refunded.`
  if (p === 'doctor-late' || (a.lateMinutes && a.status === 'waiting')) {
    return `Stay in the waiting room. If the doctor hasn’t started ${refundAfterMinutes(a, rules)} minutes after the scheduled time, the consultation is cancelled and refunded in full automatically.`
  }
  if (a.lateMinutes && !clinic) {
    return `You’re next in line. Join the waiting room: if the doctor hasn’t started ${refundAfterMinutes(a, rules)} minutes after the scheduled time while you’re waiting, it’s cancelled and refunded in full automatically.`
  }
  return null
}

/** The calendar entry (.ics) for an appointment, as a download. */
export function downloadIcs(a: ConsultAppointment) {
  const m = modeOf(a.mode)
  const start = new Date(a.startsAt)
  const end = new Date(a.endsAt)
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const esc = (t: string) => t.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n')
  const clinic = a.doctor?.clinic
  const where = m === 'clinic' && clinic ? [clinic.name, clinic.address, clinic.city].filter(Boolean).join(', ') : 'KDC+ (join from Appointments)'
  const url = typeof window !== 'undefined' ? `${window.location.origin}/my/appointments/${encodeURIComponent(a.code)}` : ''
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//KDC+//Patient portal//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${a.code}@kdcplus`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(`${MODE[m].verb} with ${a.doctor?.name ?? 'your doctor'}`)}`,
    `DESCRIPTION:${esc(`Booking ID ${a.code}. ${url}`)}`,
    `LOCATION:${esc(where)}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    'DESCRIPTION:Consultation in 30 minutes',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
  const href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = href
  link.download = `KDC-appointment-${a.code}.ics`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

/** The success ticket after booking (the app's "Appointment confirmed"), with the server's bill. */
export function BookedTicket({ a, rules, onDone }: { a: ConsultAppointment; rules: Pick<CareRules, 'waitingRoomOpensMinutes'>; onDone: () => void }) {
  const m = modeOf(a.mode)
  const total = Number(a.bill.total)
  const free = total === 0
  return (
    <div className="mx-auto max-w-xl py-4">
      <div className="flex flex-col items-center text-center">
        <span className="relative grid size-20 place-items-center">
          <span className="absolute inset-0 animate-pulse-ring rounded-full bg-vital-600/20" />
          <span className="relative grid size-16 place-items-center rounded-full bg-vital-600 text-white shadow-cta"><Check className="size-8" strokeWidth={3} aria-hidden /></span>
        </span>
        <h1 className="mt-6 font-display text-[28px] font-extrabold tracking-tight text-ink-900">Appointment confirmed</h1>
        <p className="mt-2 max-w-sm text-body text-ink-500">We’ve sent the details to your registered mobile number and email.</p>
      </div>
      <div className="mt-8 overflow-hidden rounded-card bg-white shadow-card">
        <div className="flex items-center gap-3.5 bg-gradient-to-br from-brand-900 to-brand-700 p-5 text-white">
          <Avatar name={a.doctor?.name ?? 'Doctor'} src={photoSrc(a.doctor?.photoUrl)} size={52} />
          <div className="min-w-0">
            <p className="truncate font-display text-title-sm font-bold">{a.doctor?.name ?? 'Doctor'}</p>
            <p className="truncate text-body-sm text-white/70">{a.doctor?.specialty ?? ''}</p>
          </div>
        </div>
        <div className="grid grid-cols-2 divide-x divide-ink-50 border-b border-ink-50">
          <div className="min-w-0 p-5">
            <p className="text-caption text-ink-400">Date</p>
            <p className="mt-1 font-display text-title-sm font-bold text-ink-900">{shortDate(a.date)}</p>
          </div>
          <div className="min-w-0 p-5">
            <p className="text-caption text-ink-400">Time</p>
            <p className="mt-1 font-display text-title-sm font-bold text-ink-900">{clock(a.time)}</p>
            <p className="text-caption text-ink-400">{a.durationMin} min · {MODE[m].label}</p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 border-b border-ink-50 p-5">
          <div className="min-w-0">
            <p className="text-caption text-ink-400">{free ? 'Charged' : 'Paid'}</p>
            <p className="tnum mt-0.5 font-display font-bold text-ink-900">{free ? `${rupees(0)} · ${a.isFollowUp ? 'Free follow-up' : 'Free'}` : rupees(total)}</p>
          </div>
          <Badge tone="vital" dot>Confirmed</Badge>
        </div>
        <div className="p-5">
          <p className="text-caption text-ink-400">Booking ID</p>
          <p className="tnum mt-0.5 font-display font-bold break-all text-ink-900">{a.code}</p>
        </div>
      </div>
      {a.member ? (
        <div className="mt-5">
          <VisitReports code={a.code} memberId={a.member.id} bookingFor={pendingKey(a.doctor?.code, a.member.id)} doctorName={a.doctor?.name ?? 'the doctor'} />
        </div>
      ) : null}
      <div className="mt-5 rounded-card bg-brand-50 p-5">
        <p className="text-body-sm font-bold text-brand-800">What happens next</p>
        <ul className="mt-2 space-y-1.5 text-body-sm text-brand-800/90">
          <li>· You’ll get a reminder 30 minutes before the consultation.</li>
          {m === 'clinic' ? (
            <li>· Reach the clinic a few minutes early and show your booking ID.</li>
          ) : (
            <li>· The waiting room opens {rules.waitingRoomOpensMinutes} minutes before the start: join then to test your camera and mic.</li>
          )}
          <li>· Your prescription appears in KDC+ as soon as the consultation ends.</li>
        </ul>
      </div>
      <div className="mt-6 grid gap-2 sm:grid-cols-3">
        <Button size="lg" className="shadow-cta sm:col-span-3" onClick={onDone}>
          <CalendarCheck />
          View Appointment
        </Button>
        <Button size="lg" variant="secondary" className="sm:col-span-2" onClick={() => downloadIcs(a)}>
          <CalendarPlus />
          Add to Calendar
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link href="/my/appointments">
            All
            <ArrowRight />
          </Link>
        </Button>
      </div>
    </div>
  )
}

/** A 404 from the server: a clear "not found" with the way back, instead of the raw error. */
export function NotFound({ what, back }: { what: 'Doctor' | 'Appointment'; back: { href: string; label: string } }) {
  return (
    <div className="rounded-card bg-white shadow-tile">
      <EmptyState
        icon={<SearchX />}
        title={`${what} not found`}
        body={what === 'Doctor' ? 'This doctor isn’t in the directory any more, or the link is wrong.' : 'This appointment doesn’t exist or isn’t on your account.'}
        action={<Button asChild><Link href={back.href}>{back.label}</Link></Button>}
      />
    </div>
  )
}

/** One appointment in a list. */
export function AppointmentCard({ a, className }: { a: ConsultAppointment; className?: string }) {
  const m = modeOf(a.mode)
  const I = MODE[m].Icon
  const cancelled = a.status === 'cancelled'
  const reason = cancelled ? (a.cancellation?.reason ?? null) : a.reason
  return (
    <Link
      href={`/my/appointments/${encodeURIComponent(a.code)}`}
      className={cn('group flex items-center gap-4 rounded-tile bg-white p-4 shadow-tile transition-all hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-2 focus-visible:outline-brand-600 sm:p-5', className)}
    >
      <Avatar name={a.doctor?.name ?? 'Doctor'} src={photoSrc(a.doctor?.photoUrl)} size={52} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate font-display font-bold text-ink-900 group-hover:text-brand-700">{a.doctor?.name ?? 'Doctor'}</p>
          <ApptBadge status={apptStatus(a)} />
          {a.awaitingNotes ? <Badge tone="brand">Prescription pending</Badge> : null}
        </div>
        <p className="truncate text-body-sm text-ink-500">{a.doctor?.specialty ?? ''}</p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-ink-500">
          <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-3.5 text-ink-400" aria-hidden />{apptWhen(a)}</span>
          <span className="inline-flex items-center gap-1.5"><I className="size-3.5 text-ink-400" aria-hidden />{MODE[m].verb}</span>
          {a.member ? <span className="inline-flex items-center gap-1.5"><UserRound className="size-3.5 text-ink-400" aria-hidden />{forLabel(a.member)}</span> : null}
        </p>
        {a.awaitingNotes ? <p className="mt-1.5 text-caption font-semibold text-brand-700">Your doctor is preparing the prescription</p> : null}
        {reason ? (
          // Red only for why it was cancelled; otherwise it is the patient's own reason for the visit.
          <p className={cn('mt-1.5 line-clamp-2 text-caption', cancelled ? 'text-critical-600' : 'text-ink-500')}>{reason}</p>
        ) : null}
      </div>
      <ChevronRight className="size-5 shrink-0 text-ink-300 group-hover:text-brand-600" aria-hidden />
    </Link>
  )
}

export function AppointmentCardSkeleton() {
  return (
    <div className="flex items-center gap-4 rounded-tile bg-white p-5 shadow-tile" aria-busy>
      <div className="size-[52px] animate-pulse rounded-full bg-ink-50" />
      <div className="flex-1 space-y-2">
        <div className="h-4 w-1/3 animate-pulse rounded bg-ink-50" />
        <div className="h-3 w-1/4 animate-pulse rounded bg-ink-50" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-ink-50" />
      </div>
    </div>
  )
}

/** The patient's open payment holds, each with Pay and Cancel (shown when the hold limit is reached). */
export function OpenHolds({ onPaid, onChange, hideEmpty = false }: { onPaid: (code: string) => void; onChange?: (n: number) => void; hideEmpty?: boolean }) {
  const holds = useLoad(listOpenHolds, 'holds')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const act = async (h: ConsultAppointment, what: 'pay' | 'cancel') => {
    setBusy(h.code)
    setError(null)
    try {
      if (what === 'cancel') {
        await cancelAppointment(h.code)
        holds.reload()
      } else {
        const r = await payFor(h.code, newIdempotencyKey())
        if (r.status === 'paid') onPaid(h.code)
        else if (r.status === 'failed' || r.status === 'refunded') setError(r.reason)
        else if (r.status === 'pending') setError('Your bank hasn’t confirmed that payment yet. It confirms itself, or the money is refunded.')
        holds.reload()
      }
    } catch (e) {
      setError(errorText(e))
      holds.reload()
    } finally {
      setBusy(null)
    }
  }
  const list = holds.data ?? holds.stale
  const n = holds.data?.length
  useEffect(() => {
    if (n !== undefined) onChange?.(n)
  }, [n, onChange])
  if (!list) return hideEmpty ? null : <div className="mt-3 h-14 animate-pulse rounded-tile bg-ink-50" aria-busy />
  if (!list.length) return hideEmpty ? null :  <p className="mt-3 text-body-sm text-ink-600">Those holds have just lapsed. Try booking again.</p>
  return (
    <div className="mt-3 space-y-2">
      <ul className="space-y-2">
        {list.map((h) => (
          <li key={h.code} className="flex flex-wrap items-center gap-3 rounded-tile bg-white p-3 ring-1 ring-ink-100">
            <div className="min-w-0 flex-1">
              <p className="truncate text-body-sm font-semibold text-ink-900">{h.doctor?.name ?? 'Doctor'}</p>
              <p className="text-caption text-ink-500">{apptWhen(h)} · {rupees(h.bill.total)}</p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" disabled={!!busy} onClick={() => act(h, 'pay')} aria-busy={busy === h.code}>Pay</Button>
              <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => act(h, 'cancel')}>Cancel</Button>
            </div>
          </li>
        ))}
      </ul>
      {error ? <p className="text-caption text-critical-700">{error}</p> : null}
    </div>
  )
}
