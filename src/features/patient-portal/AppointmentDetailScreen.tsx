'use client'
/**
 * One appointment, as in the app: its status, the doctor, details, payment, and what can be
 * done now: join the waiting room (video/audio) or get directions (clinic), reschedule,
 * cancel (with the server's refund quote), rate a completed consultation, open the prescription.
 * Right after booking (?booked=1) it shows the success ticket first, so a reload keeps it.
 */
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { AlertTriangle, CalendarClock, CalendarPlus, Clock, Copy, CreditCard, LifeBuoy, MapPin, MessageSquareHeart, RotateCcw, ScrollText, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/input'
import { ErrorState } from '@/components/data/primitives'
import { errorText } from '@/lib/api/errors'
import { dateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { newIdempotencyKey, payFor } from './checkout'
import { Avatar, Badge, CardSkeleton, PageHeader, Section, rupees } from './ui/premium'
import { MAX_PATIENT_RESCHEDULES, NO_SHOW_AFTER_MINUTES, cancelAppointment, cancellationQuote, getConsultAppointment, patientReschedules, photoSrc, type CancelQuote, type ConsultAppointment } from '@/services/portal/patient-consult'
import { MODE, freeCancelUntil, longDate, clock, modeOf, useCareRules, useLoad } from './consult/shared'
import { VisitReports } from './consult/visit-reports'
import { ApptBadge, BookedTicket, NotFound, apptStatus, callLive, canEnterRoom, downloadIcs, forLabel, holdOpen, isUpcoming, phaseNote, phaseOf, refundAfterMinutes, statusHeadline } from './consult/appointment-ui'
import { useVisibleInterval } from './pharmacy/parts'

const PAYMENT: Record<string, { label: string; tone: 'vital' | 'caution' | 'ink' }> = {
  paid: { label: 'Paid', tone: 'vital' },
  refunded: { label: 'Refunded', tone: 'vital' },
  partially_refunded: { label: 'Partly refunded', tone: 'vital' },
  waived: { label: 'Free follow-up', tone: 'vital' },
  unpaid: { label: 'Unpaid', tone: 'caution' },
}
const BY: Record<string, string> = { patient: 'Cancelled by you', doctor: 'Cancelled by the doctor', admin: 'Cancelled by KDC+', system: 'Cancelled by KDC+' }
const REASONS = ['I’m feeling better', 'I can’t make it at this time', 'I booked by mistake', 'I’ll consult another doctor', 'Other']

function Row({ label, value, tone }: { label: React.ReactNode; value: React.ReactNode; tone?: 'saving' | 'strong' }) {
  return (
    <div className={cn('flex min-w-0 items-baseline justify-between gap-4 py-2', tone === 'strong' && 'border-t border-dashed border-ink-100 pt-3')}>
      <dt className={cn('shrink-0 text-body-sm text-ink-500', tone === 'strong' && 'font-semibold text-ink-800')}>{label}</dt>
      <dd className={cn('tnum min-w-0 text-right text-body-sm font-medium break-words text-ink-900 [overflow-wrap:anywhere]', tone === 'saving' && 'text-vital-700', tone === 'strong' && 'font-display text-title-sm font-extrabold')}>{value}</dd>
    </div>
  )
}

function CancelDialog({ a, open, onOpenChange, onCancelled, rulesDays }: { a: ConsultAppointment; open: boolean; onOpenChange: (v: boolean) => void; onCancelled: () => void; rulesDays: number }) {
  const [quote, setQuote] = useState<{ q: CancelQuote | null; error: string | null } | null>(null)
  const [reason, setReason] = useState('')
  const [other, setOther] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    let live = true
    cancellationQuote(a.code).then(
      (q) => live && setQuote({ q, error: null }),
      (e) => live && setQuote({ q: null, error: errorText(e) }),
    )
    return () => {
      live = false
    }
  }, [open, a.code])
  const q = quote?.q
  const nothingPaid = a.status === 'pending_payment' || Number(a.bill.total) === 0 || a.paymentStatus === 'waived' || a.paymentStatus === 'unpaid'
  const body = nothingPaid
    ? a.isFollowUp || a.paymentStatus === 'waived'
      ? `This is a free follow-up, so there’s nothing to refund. Cancelling frees the slot, and you can book the free follow-up again while it’s still within ${rulesDays} days of your consultation.`
      : 'Nothing has been paid for this booking, so there’s nothing to refund.'
    : !quote
      ? 'Checking what you’ll get back…'
      : !q
        ? `${quote.error ?? 'We could not check the refund.'} You can still cancel.`
        : q.free
          ? `${rupees(q.refundAmount ?? 0)} will be refunded to the original payment method within 3–5 working days.`
          : Number(q.refundAmount ?? 0) > 0
            ? `It’s past the free-cancellation time, so a ${rupees(q.lateFee)} fee applies. ${rupees(q.refundAmount ?? 0)} will be refunded within 3–5 working days.`
            : `It’s past the free-cancellation time, so a ${rupees(q.lateFee)} fee applies and nothing is refunded.`
  const confirm = async () => {
    setBusy(true)
    try {
      await cancelAppointment(a.code, reason === 'Other' ? other : reason)
      toast.success('Appointment cancelled', { description: `Your consultation with ${a.doctor?.name ?? 'the doctor'} has been cancelled.` })
      onOpenChange(false)
      onCancelled()
    } catch (e) {
      toast.error(errorText(e) || 'We could not cancel. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent title="Cancel this appointment?" description={`${a.doctor?.name ?? 'Doctor'} · ${longDate(a.date)}, ${clock(a.time)}`}>
        <DialogBody className="space-y-4">
          <p className={cn('flex items-start gap-2.5 rounded-tile px-4 py-3 text-body-sm', q && !q.free && !nothingPaid ? 'bg-caution-50 text-caution-800' : 'bg-brand-50 text-brand-800')} aria-live="polite">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            {body}
          </p>
          <fieldset>
            <legend className="mb-2 text-body-sm font-semibold text-ink-800">Reason <span className="font-normal text-ink-400">(optional)</span></legend>
            <div className="flex flex-wrap gap-2">
              {REASONS.map((r) => (
                <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(reason === r ? '' : r)} className={cn('h-8 rounded-full px-3 text-body-sm font-medium', reason === r ? 'bg-brand-600 text-white' : 'bg-white text-ink-600 ring-1 ring-inset ring-ink-100 hover:bg-brand-50/60')}>
                  {r}
                </button>
              ))}
            </div>
            {reason === 'Other' ? <Textarea className="mt-3" rows={2} maxLength={255} value={other} onChange={(e) => setOther(e.target.value)} placeholder="Tell us why (optional)" aria-label="Other reason" /> : null}
          </fieldset>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>Keep my appointment</Button>
          <Button variant="destructive" disabled={busy || (!quote && !nothingPaid)} onClick={confirm} aria-busy={busy}>{busy ? 'Cancelling…' : 'Yes, cancel appointment'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Pays an unpaid hold through the shared checkout (as OpenHolds on the booking screen does). */
function PayHold({ a, onPaid, onChange }: { a: ConsultAppointment; onPaid: () => void; onChange: () => void }) {
  const [key] = useState(newIdempotencyKey)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pay = async () => {
    setBusy(true)
    setError(null)
    try {
      const r = await payFor(a.code, `${key}:${a.code}`)
      if (r.status === 'paid') return onPaid()
      if (r.status === 'cancelled') toast('Payment cancelled', { description: 'Nothing was charged. Pay before the hold expires to keep this slot.' })
      else if (r.status === 'failed' || r.status === 'refunded') setError(r.reason)
      else setError('Your bank hasn’t confirmed that payment yet. It confirms itself, or the money is refunded.')
      onChange()
    } catch (e) {
      setError(errorText(e))
      onChange()
    } finally {
      setBusy(false)
    }
  }
  return (
    <div>
      <Button size="lg" className="w-full shadow-cta" disabled={busy} onClick={pay} aria-busy={busy}><CreditCard />{busy ? 'Opening payment…' : `Pay ${rupees(Number(a.bill.total))}`}</Button>
      {error ? <p className="mt-2 text-center text-caption text-critical-700" role="alert">{error}</p> : null}
    </div>
  )
}

export function PatientAppointmentDetailScreen({ code, booked = false }: { code: string; booked?: boolean }) {
  const res = useLoad(() => getConsultAppointment(code), code)
  const rules = useCareRules()
  const router = useRouter()
  const pathname = usePathname()
  const [cancelling, setCancelling] = useState(false)
  const [showTicket, setShowTicket] = useState(booked)
  const a = res.data ?? res.stale
  // The waiting room opens, the doctor starts, a hold lapses: the page follows while the visit isn't over.
  useVisibleInterval(res.reload, 30_000, Boolean(a && (isUpcoming(a) || a.awaitingNotes || a.status === 'pending_payment')))
  if (res.status === 404) return <NotFound what="Appointment" back={{ href: '/my/appointments', label: 'All appointments' }} />
  if (res.error && !a) return <div className="rounded-card bg-white shadow-tile"><ErrorState message={res.error} onRetry={res.reload} /></div>
  if (!a) {
    return (
      <div className="space-y-5">
        <div className="h-10 w-72 animate-pulse rounded bg-white" />
        <div className="h-24 animate-pulse rounded-card bg-white shadow-tile" />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]"><CardSkeleton rows={6} /><CardSkeleton rows={4} /></div>
      </div>
    )
  }

  // Just booked: the ticket, until the patient moves on (the URL drops ?booked so Back/reload land here).
  if (showTicket && isUpcoming(a)) {
    return (
      <BookedTicket
        a={a}
        rules={rules}
        onDone={() => {
          setShowTicket(false)
          router.replace(pathname, { scroll: true })
        }}
      />
    )
  }

  const m = modeOf(a.mode)
  const I = MODE[m].Icon
  const upcoming = isUpcoming(a)
  const unpaidHold = a.status === 'pending_payment'
  const canPay = holdOpen(a)
  const live = callLive(a)
  const phase = phaseOf(a, rules)
  const note = phaseNote(a, rules)
  const canJoin = m !== 'clinic' && canEnterRoom(phase)
  const overdue = phase === 'overdue'
  const moved = patientReschedules(a)
  const rescheduleLimit = upcoming && !a.canReschedule && a.status === 'confirmed' && !overdue && phase !== 'started' && phase !== 'late' && moved >= MAX_PATIENT_RESCHEDULES
  const missed = a.status === 'no_show'
  const pay = (a.paymentStatus === 'waived' && !a.isFollowUp ? { label: 'Free with KDC+ Plus', tone: 'vital' as const } : PAYMENT[a.paymentStatus]) ?? { label: a.paymentStatus ? a.paymentStatus.replace(/_/g, ' ') : 'Paid', tone: 'ink' as const }
  const total = Number(a.bill.total)
  const discount = Number(a.bill.memberDiscount)
  const c = a.cancellation
  const clinic = a.doctor?.clinic
  const mapUrl = clinic ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([clinic.name, clinic.address, clinic.city].filter(Boolean).join(', '))}` : null
  const doctorHref = a.doctor ? `/my/doctors/${encodeURIComponent(a.doctor.code)}` : '/my/doctors'
  const copy = () => {
    void navigator.clipboard?.writeText(a.code).then(() => toast.success('Booking ID copied', { description: a.code }), () => undefined)
  }

  const primary = canPay ? (
    <PayHold
      a={a}
      onPaid={() => {
        toast.success('Appointment booked')
        setShowTicket(true)
        res.reload()
      }}
      onChange={res.reload}
    />
  ) : upcoming ? (
    m === 'clinic' ? (
      mapUrl ? <Button asChild size="lg" className="w-full shadow-cta"><a href={mapUrl} target="_blank" rel="noreferrer"><MapPin />Get directions</a></Button> : null
    ) : canJoin ? (
      <Button asChild size="lg" variant="success" className="w-full shadow-cta"><Link href={`/my/appointments/${encodeURIComponent(a.code)}/call`}><I />{live ? 'Rejoin call' : 'Join Waiting Room'}</Link></Button>
    ) : overdue ? (
      <Button asChild size="lg" className="w-full shadow-cta"><Link href="/my/help"><LifeBuoy />Contact support</Link></Button>
    ) : (
      <div>
        <Button size="lg" className="w-full" disabled><I />Join Waiting Room</Button>
        <p className="mt-2 text-center text-caption text-ink-400">The waiting room opens {rules.waitingRoomOpensMinutes} minutes before the start.</p>
      </div>
    )
  ) : a.prescriptionCode ? (
    <Button asChild size="lg" className="w-full shadow-cta"><Link href={`/my/prescriptions/${encodeURIComponent(a.prescriptionCode)}`}><ScrollText />View Prescription</Link></Button>
  ) : (
    <Button asChild size="lg" className="w-full shadow-cta"><Link href={doctorHref}><RotateCcw />Book again</Link></Button>
  )

  return (
    <div>
      <PageHeader back={{ href: '/my/appointments', label: 'All appointments' }} title="Appointment" badge={<ApptBadge status={apptStatus(a)} />} subtitle={a.code} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="min-w-0 space-y-5">
          <section className={cn('flex items-center gap-4 rounded-card p-5 text-white shadow-card', a.status === 'cancelled' || a.status === 'no_show' || overdue || (unpaidHold && !canPay) ? 'bg-ink-700' : canPay || (a.lateMinutes && upcoming) || phase === 'late' || phase === 'doctor-late' ? 'bg-gradient-to-br from-[#6b4a0e] to-caution-500' : 'bg-gradient-to-br from-brand-900 to-brand-600')}>
            <span className="relative grid size-11 shrink-0 place-items-center">
              {(upcoming && !overdue) || canPay ? <span className="absolute inset-0 animate-pulse-ring rounded-full bg-white/25" /> : null}
              <span className="relative grid size-11 place-items-center rounded-full bg-white/15 ring-1 ring-white/25"><Clock className="size-5" aria-hidden /></span>
            </span>
            <div className="min-w-0">
              <p className="font-display text-title-sm font-bold">{statusHeadline(a, rules)}</p>
              <p className="text-body-sm text-white/75">{longDate(a.date)} · {clock(a.time)}</p>
              {note ? <p className="mt-1 text-caption text-white/85">{note}</p> : null}
            </div>
          </section>

          {a.awaitingNotes ? (
            <p role="status" className="flex items-start gap-3 rounded-tile bg-brand-50 px-4 py-3 text-body-sm text-brand-800">
              <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span><strong>Prescription on the way.</strong> Your doctor is finishing the consultation notes. We’ll notify you as soon as the prescription is ready.</span>
            </p>
          ) : null}

          <Section padded={false}>
            <Link href={doctorHref} className="flex items-center gap-4 p-5 hover:bg-ink-50/40 sm:p-6">
              <Avatar name={a.doctor?.name ?? 'Doctor'} src={photoSrc(a.doctor?.photoUrl)} size={56} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-title-sm font-bold text-ink-900">{a.doctor?.name ?? 'Doctor'}</p>
                <p className="truncate text-body-sm text-ink-500">{a.doctor?.specialty}</p>
                {clinic?.name ? <p className="truncate text-caption text-ink-400">{[clinic.name, clinic.city].filter(Boolean).join(' · ')}</p> : null}
              </div>
              <span className="text-body-sm font-semibold text-brand-700">View profile</span>
            </Link>
          </Section>

          <Section title="Appointment details">
            <dl className="divide-y divide-ink-50">
              <Row label="Consultation type" value={<span className="inline-flex items-center gap-1.5"><I className="size-4 text-ink-400" aria-hidden />{MODE[m].verb}{a.isFollowUp ? ' · Follow-up' : ''}</span>} />
              <Row label="Date" value={longDate(a.date)} />
              <Row label="Time" value={clock(a.time)} />
              <Row label="Duration" value={`${a.durationMin} minutes`} />
              {m === 'clinic' && clinic ? <Row label="Location" value={[clinic.name, clinic.address, clinic.city].filter(Boolean).join(', ')} /> : null}
              <Row label="Patient" value={forLabel(a.member) || '—'} />
              {a.reason && a.status !== 'cancelled' ? <Row label="Reason for visit" value={a.reason} /> : null}
              <Row label="Booking ID" value={<button type="button" onClick={copy} className="inline-flex items-center gap-1.5 hover:text-brand-700">{a.code}<Copy className="size-3.5 text-ink-400" aria-hidden /><span className="sr-only">Copy</span></button>} />
            </dl>
          </Section>

          {a.member && !unpaidHold ? <VisitReports code={a.code} memberId={a.member.id} doctorName={a.doctor?.name ?? 'the doctor'} /> : null}

          {missed ? (
            <Section title="Missed consultation">
              <p className="text-body-sm text-ink-600">
                {c?.by === 'doctor' ? 'The doctor' : 'KDC+'} marked this consultation as missed{c?.at ? ` on ${dateTime(c.at)}` : ''}: nobody joined{' '}
                {m === 'clinic' ? 'at the clinic' : 'the waiting room'} within {NO_SHOW_AFTER_MINUTES} minutes of the start time.
              </p>
              <p className="mt-3 text-body-sm text-ink-600">
                Missed consultations aren’t refunded, because the doctor’s time was kept for you. If you did join, or something went wrong on our side, contact support and we’ll look into it.
              </p>
              <Button asChild variant="secondary" size="sm" className="mt-4"><Link href="/my/help"><LifeBuoy />Contact support</Link></Button>
            </Section>
          ) : c ? (
            <Section title="Cancellation">
              <dl className="divide-y divide-ink-50">
                <Row label="Status" value={BY[c.by ?? ''] ?? 'Cancelled'} />
                <Row label="Cancelled on" value={dateTime(c.at)} />
                {c.reason ? <Row label="Reason" value={c.reason} /> : null}
                {c.refundAmount != null ? <Row label="Refund amount" value={rupees(c.refundAmount)} tone="saving" /> : null}
                {Number(c.lateFee) > 0 ? <Row label="Late-cancellation fee" value={rupees(c.lateFee)} /> : null}
              </dl>
              {Number(a.bill.total) === 0 ? <p className="mt-3 text-caption text-ink-400">Nothing was paid for this booking, so there was nothing to refund.</p> : null}
              {c.refundAmount != null && Number(c.refundAmount) > 0 ? <p className="mt-3 text-caption text-ink-400">Credited to {a.paidVia ?? 'the original payment method'} within 3–5 working days.</p> : null}
            </Section>
          ) : null}

          {a.feedback ? (
            <Section title="Your feedback">
              <p className="text-body-sm text-ink-700">{'★'.repeat(a.feedback.rating)}<span className="text-ink-200">{'★'.repeat(5 - a.feedback.rating)}</span></p>
              {a.feedback.tags.length ? <div className="mt-2 flex flex-wrap gap-2">{a.feedback.tags.map((t) => <Badge key={t} tone="brand">{t}</Badge>)}</div> : null}
              {a.feedback.note ? <p className="mt-2 text-body-sm text-ink-600">{a.feedback.note}</p> : null}
            </Section>
          ) : null}
        </div>

        <aside className="space-y-5 lg:sticky lg:top-20">
          <div className="rounded-card bg-white p-5 shadow-card">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-title-sm font-bold text-ink-900">Payment</h2>
              <Badge tone={pay.tone} dot>{pay.label}</Badge>
            </div>
            <dl className="mt-3">
              <Row label="Consultation fee" value={rupees(a.bill.fee)} />
              <Row label="Platform fee" value={rupees(a.bill.platformFee)} />
              {discount ? <Row label={a.bill.discountLabel ?? 'KDC+ Plus discount'} value={`− ${rupees(discount)}`} tone="saving" /> : null}
              {total === 0 && a.isFollowUp ? <Row label="Free follow-up" value="Nothing to pay" tone="saving" /> : null}
              <Row label={a.paymentStatus === 'unpaid' || unpaidHold ? 'Total to pay' : 'Total paid'} value={rupees(total)} tone="strong" />
            </dl>
            {a.paidVia ? <p className="mt-1 text-caption text-ink-400">{a.paidVia}</p> : null}
            <div className="mt-5 space-y-2">
              {primary}
              {a.doctorLate ? <p className="rounded-tile bg-caution-50 px-3 py-2.5 text-body-sm text-caution-800"><strong>{a.doctor?.name ?? 'The doctor'} hasn’t joined yet.</strong> You can reschedule for free, or keep waiting: if the doctor doesn’t join within {refundAfterMinutes(a, rules)} minutes of the scheduled time, you’re refunded automatically.</p> : null}
              {a.canReschedule ? (
                <Button asChild variant="secondary" className="w-full"><Link href={`/my/appointments/${encodeURIComponent(a.code)}/reschedule`}><CalendarClock />Reschedule</Link></Button>
              ) : null}
              {rescheduleLimit ? <p className="text-center text-caption text-ink-400">You’ve already moved this {MAX_PATIENT_RESCHEDULES} times, the most allowed. To change it again, cancel and book a new time.</p> : null}
              {upcoming && !overdue ? (
                <Button variant="ghost" className="w-full" onClick={() => downloadIcs(a)}><CalendarPlus />Add to calendar</Button>
              ) : null}
              {a.canCancel ? (
                <Button variant="destructive-soft" className="w-full" onClick={() => setCancelling(true)}><XCircle />Cancel</Button>
              ) : null}
              {a.status === 'completed' && a.canGiveFeedback ? (
                <Button asChild variant="secondary" className="w-full"><Link href={`/my/appointments/${encodeURIComponent(a.code)}/complete`}><MessageSquareHeart />Rate this consultation</Link></Button>
              ) : null}
              {a.prescriptionCode && upcoming ? (
                <Button asChild variant="secondary" className="w-full"><Link href={`/my/prescriptions/${encodeURIComponent(a.prescriptionCode)}`}><ScrollText />View Prescription</Link></Button>
              ) : null}
            </div>
          </div>
          {unpaidHold && a.canCancel ? (
            <p className="flex items-start gap-2.5 rounded-tile bg-brand-50 px-4 py-3 text-body-sm text-brand-800">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>Nothing has been paid yet, so you can cancel this hold at no charge.</span>
            </p>
          ) : a.canCancel && Number(a.bill.total) > 0 ? (
            <p className="flex items-start gap-2.5 rounded-tile bg-caution-50 px-4 py-3 text-body-sm text-caution-800">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                <strong>Free cancellation until {freeCancelUntil(a.startsAt, rules.freeCancelMinutes)}</strong>
                <br />
                Cancelling after this time is charged at {rules.lateCancelFeePercent}% of the consultation fee.
              </span>
            </p>
          ) : null}
          <Link href="/my/help" className="flex items-center gap-2.5 rounded-tile bg-white px-4 py-3 text-body-sm font-medium text-ink-700 shadow-tile hover:text-brand-700">
            <LifeBuoy className="size-4 shrink-0 text-brand-600" aria-hidden />
            Need help with this appointment?
          </Link>
        </aside>
      </div>
      <CancelDialog key={String(cancelling)} a={a} open={cancelling} onOpenChange={setCancelling} onCancelled={res.reload} rulesDays={rules.freeFollowUpDays} />
    </div>
  )
}
