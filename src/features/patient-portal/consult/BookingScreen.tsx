'use client'
/**
 * Book a consultation, as in the app: Type → Date → Slot → Pay (who it's for, the bill), then
 * the success ticket on the appointment's own page (/my/appointments/:code?booked=1, so a reload
 * or Back keeps it). The step, mode, date and time are in the URL (?step=&mode=&date=&time=); a
 * date or time that isn't bookable (past, beyond the booking horizon, a closed day, off the slot
 * grid, taken) sends the patient back to the Date or Slot step with the reason.
 *
 * Paying: the server holds the slot and prices it (POST /patient/appointments), then checkout.ts
 * pays that hold through Cashfree. While a hold exists its bill (the server's) is what's shown.
 * The hold is kept with its idempotency key while the same choice is retried, so a retry pays the
 * same booking instead of holding twice; it's cancelled when payment can't start or the patient
 * gives up on it (changes the choice or leaves), so it doesn't count against the hold limit.
 * A payment still pending at the bank is checked every 5 s (like the app's checkLatePayment).
 */
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Info, Lock, MapPin, ShieldCheck, Sparkles, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/input'
import { ErrorState } from '@/components/data/primitives'
import { ApiError, errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { newIdempotencyKey, paidLater, payFor } from '../checkout'
import { MemberPicker } from '../shared/pickers'
import { Avatar, Badge, CardSkeleton, FlowLayout, PageHeader, Section, Stepper, SummaryCard, Tile, rupees, type SummaryRow } from '../ui/premium'
import {
  cancelAppointment,
  getAvailability,
  getDoctor,
  getSlots,
  holdAppointment,
  listConsultAppointments,
  memberSaving,
  photoSrc,
  type ConsultAppointment,
  type ConsultMode,
  type DoctorDetail,
} from '@/services/portal/patient-consult'
import { BOOKABLE_MODES, DateSkeleton, DateStrip, MODE, SlotGrid, SlotSkeleton, addDays, clock, doctorSpecialty, freeCancelUntil, isMode, longDate, shortDate, slotLabel, todayIst, useCareRules, useLoad, usePlus } from './shared'
import { NotFound, OpenHolds } from './appointment-ui'
import { pendingKey } from './pending-reports'
import { PendingReportsCard } from './visit-reports'
import { useNow } from '../../pharmacy-portal/order-wave2'

const STEPS = ['Type', 'Date', 'Slot', 'Pay']
type Step = 'type' | 'date' | 'slot' | 'pay'
const WINDOW = 14
/** Late payment recovery, as the app: every 5 s, 36 times (3 minutes). */
const LATE_POLL_MS = 5000
const LATE_POLLS = 36

interface Inflight {
  key: string
  hold: ConsultAppointment
  idem: string
  /** A payment window was opened for this hold and may still complete: never cancel it then. */
  paying: boolean
}

type Failure = { title: string; body: string; kind: 'failed' | 'cancelled' | 'refunded' | 'pending' | 'unavailable' | 'holds' | 'repriced' | 'error' }

const isoOk = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) ? v : null)
const timeOk = (v: string | null) => (v && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null)

function DoctorStrip({ d }: { d: DoctorDetail }) {
  return (
    <div className="flex items-center gap-3">
      <Avatar name={d.name} src={photoSrc(d.photoUrl)} size={48} />
      <div className="min-w-0">
        <p className="truncate font-display font-bold text-ink-900">{d.name}</p>
        <p className="truncate text-body-sm text-ink-500">{doctorSpecialty(d)}{d.experienceYears ? ` · ${d.experienceYears} yrs` : ''}</p>
      </div>
    </div>
  )
}

function Notice({ children, tone = 'caution' }: { children: React.ReactNode; tone?: 'caution' | 'brand' }) {
  return (
    <p role="status" className={cn('flex items-start gap-3 rounded-tile px-4 py-3 text-body-sm', tone === 'caution' ? 'bg-caution-50 text-caution-800' : 'bg-brand-50 text-brand-800')}>
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  )
}

export function BookingScreen({ code }: { code: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const rules = useCareRules()
  const plus = usePlus()
  const now = useNow()
  const doc = useLoad(() => getDoctor(code), code)
  const d = doc.data

  // Audio is no longer booked: an old ?mode=audio link is ignored like any unknown type.
  const qMode = BOOKABLE_MODES.find((m) => m === sp.get('mode')) ?? null
  const mode: ConsultMode | null = d ? (isMode(qMode) && d.modes.includes(qMode) ? qMode : null) : isMode(qMode) ? qMode : null
  const badMode = Boolean(d && qMode && !mode)
  const date = isoOk(sp.get('date'))
  const time = timeOk(sp.get('time'))
  const asked = sp.get('step') as Step | null

  const go = useCallback(
    (patch: Record<string, string | null>, push = true) => {
      const p = new URLSearchParams(sp.toString())
      for (const [k, v] of Object.entries(patch)) {
        if (v) p.set(k, v)
        else p.delete(k)
      }
      const url = `${pathname}?${p.toString()}`
      if (push) router.push(url, { scroll: false })
      else router.replace(url, { scroll: false })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [sp, pathname, router],
  )

  /* -------------------------------------------------- dates and slots */
  const today = todayIst()
  const horizonEnd = addDays(today, rules.bookingHorizonDays)
  // A deep-linked date within reach opens the strip on its fortnight.
  const [windowStart, setWindowStart] = useState(() => (date && date > today && date <= addDays(today, 60) ? date : today))
  const dateIssue: string | null = !date ? null : date < today ? 'past' : date > horizonEnd ? 'horizon' : null
  const avail = useLoad(() => (mode ? getAvailability(code, mode, windowStart, WINDOW) : Promise.resolve(null)), `${code}-${mode}-${windowStart}`)
  const slots = useLoad(() => (mode && date && !dateIssue ? getSlots(code, mode, date) : Promise.resolve(null)), `s-${code}-${mode}-${date}-${dateIssue}`)

  /* -------------------------------------------------- paying (state used by validation) */
  const [memberIds, setMemberIds] = useState<number[]>([])
  const onMembers = useCallback((ids: number[]) => setMemberIds(ids), [])
  const [reason, setReason] = useState('')
  const [inflight, setInflight] = useState<Inflight | null>(null)
  const purchaseKey = JSON.stringify([code, mode, date, time, memberIds[0]])
  const held = inflight?.key === purchaseKey ? inflight : null

  // Why the chosen day or time can't be booked (from the server's own slot list).
  const daySlots = slots.data
  const dayProblem = dateIssue ?? (!daySlots ? (slots.error ? 'error' : null) : daySlots.onLeave ? 'leave' : !daySlots.slots.length ? 'closed' : !daySlots.slots.some((s) => s.available) ? 'full' : null)
  const slot = time ? daySlots?.slots.find((s) => s.time === time) : undefined
  const timeProblem = !time || !daySlots || dayProblem || held ? null : !slot ? 'offgrid' : !slot.available ? 'taken' : null
  const slotOpen = Boolean(held || (slot && slot.available))

  // The furthest step the choices so far allow, then back to where the date or time needs choosing again.
  let step: Step = !mode ? 'type' : asked === 'type' ? 'type' : !date || asked === 'date' ? 'date' : !time || asked === 'slot' ? 'slot' : 'pay'
  if ((step === 'slot' || step === 'pay') && dayProblem && dayProblem !== 'error') step = 'date'
  else if (step === 'pay' && timeProblem) step = 'slot'
  const stepIndex = STEPS.indexOf(step.charAt(0).toUpperCase() + step.slice(1))

  const dayText =
    date && dayProblem
      ? {
          past: `${shortDate(date)} has already passed. Choose a day from today on.`,
          horizon: `Bookings open up to ${rules.bookingHorizonDays} days ahead (until ${shortDate(horizonEnd)}). Choose an earlier day.`,
          leave: `${d?.name ?? 'The doctor'} is on leave and isn’t taking bookings right now.`,
          closed: `${d?.name ?? 'The doctor'} isn’t consulting on ${shortDate(date)}. Choose another day.`,
          full: `Every time on ${shortDate(date)} is booked. Choose another day.`,
          error: null,
        }[dayProblem]
      : null
  const timeText = date && time && timeProblem ? (timeProblem === 'offgrid' ? `${clock(time)} isn’t one of ${d?.name ?? 'the doctor'}’s open times on ${shortDate(date)}. Choose a time below.` : `The ${clock(time)} slot was just taken. Choose another time.`) : null

  // "Earliest available": only on the Date step, from the strip already loaded, at most two slot lists.
  const firstOpen = windowStart === today ? (avail.data?.days ?? []).filter((x) => !x.closed && x.freeSlots > 0).slice(0, 2) : []
  const earliest = useLoad(async () => {
    if (!mode || step !== 'date' || !firstOpen.length) return []
    const found: { date: string; time: string }[] = []
    for (const day of firstOpen) {
      const s = await getSlots(code, mode, day.date)
      for (const x of s.slots.filter((y) => y.available)) {
        found.push({ date: day.date, time: x.time })
        if (found.length === 2) return found
      }
    }
    return found
  }, `e-${code}-${mode}-${step === 'date'}-${firstOpen.map((x) => x.date).join()}`)

  /* -------------------------------------------------- free follow-up (the server decides; this predicts it) */
  const history = useLoad(
    () => (step === 'pay' && d?.freeFollowUp && rules.freeFollowUpDays > 0 ? Promise.all([listConsultAppointments('completed'), listConsultAppointments('upcoming')]) : Promise.resolve(null)),
    `h-${step === 'pay'}-${d?.freeFollowUp}-${rules.freeFollowUpDays}`,
  )
  const followUp = (() => {
    if (!history.data || !d || !date || !time || !memberIds[0]) return false
    const startsAt = Date.parse(`${date}T${time}:00+05:30`)
    const [done, upcoming] = history.data
    const mine = (a: ConsultAppointment) => a.doctor?.code === d.code && a.member?.id === memberIds[0]
    const prior = done.filter((a) => mine(a) && !a.isFollowUp && startsAt - Date.parse(a.endsAt) <= rules.freeFollowUpDays * 86_400_000 && Date.parse(a.endsAt) <= startsAt).sort((a, b) => b.endsAt.localeCompare(a.endsAt))[0]
    if (!prior) return false
    return ![...done, ...upcoming].some((a) => mine(a) && a.isFollowUp && a.startsAt > prior.startsAt)
  })()

  /* -------------------------------------------------- the bill: the server's once it holds the slot */
  const fee = d && mode ? (d.fees[mode] ?? 0) : 0
  const rate = plus?.rate ?? 0
  // A KDC+ Plus member's consultation is free (Settings → healthcare.memberFreeConsultations); the server confirms it.
  const memberFree = Boolean(plus?.active && rules.memberFreeConsultations)
  const estimate = followUp
    ? { fee: 0, platformFee: 0, discount: 0, label: 'Free follow-up', total: 0 }
    : memberFree
      ? { fee, platformFee: 0, discount: fee, label: 'KDC+ Plus: free consultation', total: 0 }
      : { fee, platformFee: rules.platformFee, discount: memberSaving(fee, rate), label: `KDC+ Plus · ${rate}% off`, total: fee + rules.platformFee - memberSaving(fee, rate) }
  const bill = held
    ? { fee: Number(held.hold.bill.fee), platformFee: Number(held.hold.bill.platformFee), discount: Number(held.hold.bill.memberDiscount), label: held.hold.bill.discountLabel ?? 'KDC+ Plus discount', total: Number(held.hold.bill.total) }
    : estimate
  const free = bill.total === 0
  const listedFee = held ? bill.fee : fee

  /* -------------------------------------------------- paying */
  const [busy, setBusy] = useState<null | 'holding' | 'paying'>(null)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [failureKey, setFailureKey] = useState(purchaseKey)
  if (failureKey !== purchaseKey) {
    setFailureKey(purchaseKey)
    setFailure(null)
  }

  const inflightRef = useRef<Inflight | null>(null)
  const done = useCallback((a: ConsultAppointment | string) => {
    inflightRef.current = null
    setInflight(null)
    router.replace(`/my/appointments/${encodeURIComponent(typeof a === 'string' ? a : a.code)}?booked=1`)
  }, [router])

  // Gives back a hold nobody will pay for (so it doesn't count against the limit or block the slot).
  useEffect(() => {
    inflightRef.current = inflight
  }, [inflight])
  const release = useCallback((h: Inflight | null) => {
    if (h && !h.paying) void cancelAppointment(h.hold.code).catch(() => undefined)
  }, [])
  // The choice changed: the old hold is abandoned.
  useEffect(() => {
    const h = inflightRef.current
    if (h && h.key !== purchaseKey) {
      release(h)
      inflightRef.current = null
      setInflight(null)
    }
  }, [purchaseKey, release])
  // Leaving the booking page abandons the hold too.
  useEffect(() => () => release(inflightRef.current), [release])

  // Late payment recovery: the bank may confirm after checkout gave up waiting.
  const watching = held && (failure?.kind === 'pending' || failure?.kind === 'failed') ? held : null
  useEffect(() => {
    if (!watching) return
    let alive = true
    let tries = 0
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      if (!alive) return
      const r = await paidLater(watching.hold.code, watching.idem).catch(() => null)
      if (!alive) return
      if (r === 'paid') return done(watching.hold)
      if (r === 'refunded') {
        inflightRef.current = null
        setInflight(null)
        setFailure({ kind: 'refunded', title: 'Payment refunded', body: 'Your payment went through, but the slot couldn’t be kept, so it’s being refunded to the same account (usually 5–7 working days).' })
        return
      }
      if (++tries < LATE_POLLS) timer = setTimeout(tick, LATE_POLL_MS)
    }
    timer = setTimeout(tick, LATE_POLL_MS)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [watching, done])

  const pay = async () => {
    if (!d || !mode || !date || !time || !memberIds[0] || busy) return
    setFailure(null)
    let current = held
    try {
      if (!current) {
        setBusy('holding')
        const hold = await holdAppointment({ doctorCode: d.code, memberId: memberIds[0], mode, date, time, reason })
        current = { key: purchaseKey, hold, idem: newIdempotencyKey(), paying: false }
        inflightRef.current = current
        setInflight(current)
        if (!hold.paymentRequired) return done(hold)
        // The server's bill differs from what was on screen (e.g. not a free follow-up after all): show it first.
        if (Number(hold.bill.total) !== estimate.total) {
          if (!rules.paymentsOnline) {
            release(current)
            inflightRef.current = null
            setInflight(null)
            setFailure({ kind: 'unavailable', title: 'Online payments aren’t available', body: `This booking costs ${rupees(hold.bill.total)}, and online payments aren’t available on KDC+ right now, so it can’t be booked here. Nothing was charged.` })
            return
          }
          setFailure({ kind: 'repriced', title: `The total is ${rupees(hold.bill.total)}`, body: 'This is the server’s bill for this booking (shown on the right). Your slot is held: pay now to confirm it.' })
          return
        }
      }
      if (!current.hold.paymentRequired) return done(current.hold)
      setBusy('paying')
      current = { ...current, paying: true }
      inflightRef.current = current
      setInflight(current)
      const r = await payFor(current.hold.code, current.idem)
      if (r.status === 'paid') return done(current.hold)
      if (r.status === 'refunded') {
        inflightRef.current = null
        setInflight(null)
        setFailure({ kind: 'refunded', title: 'Payment refunded', body: r.reason })
        return
      }
      // Dismissed with nothing paid: the hold can be given back if the patient leaves.
      if (r.status === 'cancelled') {
        current = { ...current, paying: false }
        inflightRef.current = current
        setInflight(current)
        setFailure({ kind: 'cancelled', title: 'Payment cancelled', body: 'Payment cancelled. Nothing was charged.' })
      } else if (r.status === 'failed') setFailure({ kind: 'failed', title: 'Payment didn’t go through', body: r.reason })
      else setFailure({ kind: 'pending', title: 'Waiting for your bank', body: 'Your bank hasn’t confirmed the payment yet. We’re checking every few seconds: if money was taken, the booking confirms itself here, or the amount is refunded.' })
    } catch (e) {
      const msg = errorText(e)
      const status = e instanceof ApiError ? e.status : 0
      if (status === 503 || (status === 409 && /payments? (aren|are not|isn)/i.test(msg))) {
        // Payment can't start: give the slot back now rather than leave a hold that can't be paid.
        if (current) release({ ...current, paying: false })
        inflightRef.current = null
        setInflight(null)
        setFailure({ kind: 'unavailable', title: 'Online payments aren’t available', body: `${msg.replace(/,? or choose cash where it’s offered\.?/, '.')} Your slot wasn’t kept and nothing was charged.` })
      } else if (status === 409 && /waiting for payment/i.test(msg)) {
        setFailure({ kind: 'holds', title: 'You have bookings waiting for payment', body: 'You can hold only a few unpaid bookings at a time. Pay for one or cancel it, then book this slot.' })
      } else if (status === 409 && /upcoming appointments/i.test(msg)) {
        setFailure({ kind: 'error', title: 'Too many upcoming appointments', body: `${msg} Cancel one you no longer need, then book again.` })
      } else if (status === 409 && /profile/i.test(msg)) {
        setFailure({ kind: 'error', title: 'Complete your profile first', body: msg })
      } else if (status === 409 || status === 422 || status === 400) {
        // The slot was taken, or the hold lapsed: choose again.
        inflightRef.current = null
        setInflight(null)
        slots.reload()
        setFailure({ kind: 'error', title: 'This slot is no longer available', body: /hold|expired/i.test(msg) ? 'This booking’s hold has expired, so nothing was charged. Please choose again.' : msg })
      } else setFailure({ kind: 'error', title: current ? 'Payment didn’t go through' : 'We couldn’t hold this slot', body: msg })
    } finally {
      setBusy(null)
    }
  }

  /* -------------------------------------------------- render */
  if (doc.status === 404) return <NotFound what="Doctor" back={{ href: '/my/doctors', label: 'Find a doctor' }} />
  if (doc.error) return <div className="rounded-card bg-white shadow-tile"><ErrorState message={doc.error} onRetry={doc.reload} /></div>
  if (!d) {
    return (
      <div className="space-y-5">
        <div className="h-10 w-64 animate-pulse rounded bg-white" />
        <div className="h-14 animate-pulse rounded-card bg-white shadow-tile" />
        <FlowLayout summary={<CardSkeleton rows={4} />}><CardSkeleton rows={6} /></FlowLayout>
      </div>
    )
  }

  const paymentsOff = !rules.paymentsOnline && !free
  const summaryRows: SummaryRow[] = [
    ...(mode ? [{ label: 'Consultation type', value: MODE[mode].verb }] : []),
    ...(date && !dayProblem ? [{ label: 'Date', value: shortDate(date) }] : []),
    ...(time && !dayProblem && !timeProblem ? [{ label: 'Time', value: clock(time) }] : []),
    ...(daySlots ? [{ label: 'Duration', value: `${daySlots.slotMinutes} minutes` }] : []),
    ...(mode ? [{ label: 'Consultation fee', value: followUp && !held ? 'Free follow-up' : rupees(listedFee) }, { label: 'Platform fee', value: rupees(bill.platformFee) }] : []),
    ...(bill.discount ? [{ label: bill.label, value: `− ${rupees(bill.discount)}`, tone: 'saving' as const }] : []),
  ]
  const retrying = failure && held && ['failed', 'cancelled', 'pending', 'repriced', 'error'].includes(failure.kind)

  const cta =
    step === 'type' ? (
      <Button size="lg" className="w-full shadow-cta" disabled={!mode} onClick={() => go({ step: null })}>Continue</Button>
    ) : step === 'date' ? (
      <Button size="lg" className="w-full shadow-cta" disabled={!date || !!dayProblem} onClick={() => go({ step: null })}>Continue</Button>
    ) : step === 'slot' ? (
      <Button size="lg" className="w-full shadow-cta" disabled={!slotOpen} onClick={() => go({ step: null })}>Continue</Button>
    ) : (
      <Button size="lg" className="w-full shadow-cta" disabled={!!busy || !slotOpen || !memberIds[0] || paymentsOff || failure?.kind === 'unavailable' || failure?.kind === 'holds'} onClick={pay} aria-busy={!!busy}>
        {free ? <Check /> : <Lock />}
        {busy === 'holding' ? 'Holding your slot…' : busy === 'paying' ? 'Confirming your payment…' : free ? (followUp ? 'Confirm free follow-up' : 'Confirm booking') : failure?.kind === 'repriced' ? `Pay ${rupees(bill.total)}` : retrying ? 'Retry payment' : 'Proceed to Payment'}
      </Button>
    )

  const back = step === 'type' ? null : step === 'date' ? { step: 'type' } : step === 'slot' ? { step: 'date' } : { step: 'slot' }

  return (
    <div>
      <PageHeader back={{ href: `/my/doctors/${encodeURIComponent(d.code)}`, label: d.name }} title={step === 'pay' ? 'Appointment summary' : 'Book consultation'} subtitle={step === 'slot' && date ? longDate(date) : undefined} />
      <Stepper steps={STEPS} current={stepIndex} />
      <FlowLayout
        summary={
          <SummaryCard
            title="Your booking"
            lead={<DoctorStrip d={d} />}
            rows={summaryRows}
            total={mode ? bill.total : undefined}
            totalLabel={held ? 'Total payable (held)' : followUp ? 'Total' : 'Total payable'}
            action={
              <div className="space-y-2">
                {cta}
                {back ? (
                  <Button variant="ghost" className="w-full" disabled={!!busy} onClick={() => go(back)}>
                    <ChevronLeft />
                    Back
                  </Button>
                ) : null}
              </div>
            }
            note={
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="size-3.5" aria-hidden />
                {free ? 'Nothing to pay for this booking' : 'Inclusive of all taxes · Secure payment by Cashfree'}
              </span>
            }
          />
        }
      >
        {step === 'type' ? (
          <Section title="How would you like to consult?" description="You can change this later, before you pay.">
            <div className="space-y-3">
              {badMode ? <Notice>{d.name} doesn’t offer {MODE[qMode as ConsultMode]?.short.toLowerCase() ?? 'that kind of'} consultations. Choose one of the types below.</Notice> : null}
              {d.modes.map((m) => {
                const I = MODE[m].Icon
                const on = m === mode
                return (
                  <Tile key={m} selected={on} onClick={() => go({ mode: m, step: null, date: null, time: null })} className="relative overflow-hidden p-5">
                    {MODE[m].tag ? <span className="absolute top-0 right-0 rounded-bl-xl bg-brand-600 px-2.5 py-1 text-micro font-bold tracking-wide text-white uppercase">{MODE[m].tag}</span> : null}
                    <div className="flex items-start gap-4">
                      <span className={cn('grid size-12 shrink-0 place-items-center rounded-tile', on ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-600')}><I className="size-5" aria-hidden /></span>
                      <div className="min-w-0 flex-1 pr-6">
                        <p className="font-display text-title-sm font-bold text-ink-900">{MODE[m].label}</p>
                        <p className="mt-1 text-body-sm text-ink-500">{MODE[m].blurb}</p>
                      </div>
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-ink-50 pt-3">
                      <span className="flex gap-2">
                        {m === 'clinic' ? <Badge>Physical exam</Badge> : null}
                      </span>
                      <span className="flex items-center gap-1 font-display font-extrabold text-ink-900">
                        {rupees(d.fees[m] ?? 0)}
                        <ChevronRight className="size-4 text-ink-300" aria-hidden />
                      </span>
                    </div>
                  </Tile>
                )
              })}
              <p className="flex items-start gap-2 rounded-tile bg-brand-50 px-4 py-3 text-body-sm text-brand-800">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span><strong>Not sure which to pick?</strong> Video works for most new problems and follow-ups. Choose a clinic visit when the doctor needs to examine you.</span>
              </p>
            </div>
          </Section>
        ) : null}

        {step !== 'type' && mode ? (
          <p className="flex flex-wrap items-center gap-2 rounded-tile bg-brand-50 px-4 py-2.5 text-body-sm font-semibold text-brand-700">
            {(() => {
              const I = MODE[mode].Icon
              return <I className="size-4" aria-hidden />
            })()}
            {MODE[mode].verb}{daySlots ? ` · ${daySlots.slotMinutes} min` : ''} · {rupees(fee)}
            <button type="button" className="ml-auto text-caption font-semibold underline-offset-2 hover:underline" onClick={() => go({ step: 'type' })}>Change</button>
          </p>
        ) : null}

        {mode === 'clinic' && step !== 'type' && d.clinic ? (
          <Section>
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 size-5 shrink-0 text-brand-600" aria-hidden />
              <div className="min-w-0">
                <p className="font-semibold text-ink-900">{d.clinic.name || d.hospital || 'Clinic'}</p>
                <p className="text-body-sm break-words text-ink-500">{[d.clinic.address, d.clinic.city, d.clinic.pincode].filter(Boolean).join(', ')}</p>
              </div>
            </div>
          </Section>
        ) : null}

        {step === 'date' || step === 'slot' ? (
          <Section
            title="Select date"
            action={
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="icon-sm" aria-label="Earlier dates" disabled={windowStart <= today} onClick={() => setWindowStart(addDays(windowStart, -WINDOW) < today ? today : addDays(windowStart, -WINDOW))}><ChevronLeft /></Button>
                <Button variant="ghost" size="icon-sm" aria-label="Later dates" disabled={addDays(windowStart, WINDOW) > horizonEnd} onClick={() => setWindowStart(addDays(windowStart, WINDOW))}><ChevronRight /></Button>
              </div>
            }
          >
            {step === 'date' && dayText ? <div className="mb-4"><Notice>{dayText}</Notice></div> : null}
            {avail.data?.onLeave ? (
              <p className="rounded-tile bg-caution-50 px-4 py-3 text-body-sm text-caution-700">{d.name} is on leave and isn’t taking bookings right now.</p>
            ) : avail.error ? (
              <p className="text-body-sm text-critical-700">{avail.error}</p>
            ) : !avail.data ? (
              <DateSkeleton n={WINDOW} />
            ) : (
              <DateStrip days={avail.data.days.filter((x) => x.date <= horizonEnd)} value={dayProblem ? null : date} onChange={(x) => go({ date: x, time: null, step: step === 'slot' ? 'slot' : null }, step !== 'slot')} />
            )}
            {step === 'date' && earliest.data?.length ? (
              <div className="mt-6">
                <p className="mb-2 text-caption font-bold tracking-wide text-ink-400 uppercase">Earliest available</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {earliest.data.map((s, i) => (
                    <Tile key={`${s.date}${s.time}`} onClick={() => go({ date: s.date, time: s.time, step: null })}>
                      <p className="text-body-sm font-semibold text-ink-700">{slotLabel(s.date, s.time).split(', ').slice(0, -1).join(', ')}</p>
                      <p className={cn('font-display text-title-sm font-extrabold', i === 0 ? 'text-vital-700' : 'text-ink-900')}>{clock(s.time)}</p>
                    </Tile>
                  ))}
                </div>
              </div>
            ) : null}
          </Section>
        ) : null}

        {step === 'slot' && date ? (
          <Section title="Select time" description={longDate(date)}>
            {timeText ? <div className="mb-4"><Notice>{timeText}</Notice></div> : null}
            {slots.error ? (
              <ErrorState message={slots.error} onRetry={slots.reload} />
            ) : !slots.data ? (
              <SlotSkeleton />
            ) : !slots.data.slots.some((s) => s.available) ? (
              <div className="flex items-start gap-3 rounded-tile bg-caution-50 px-4 py-3 text-body-sm text-caution-800">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span><strong>No open slots on this day.</strong> Pick another date to see the doctor’s open times.</span>
              </div>
            ) : (
              <SlotGrid slots={slots.data.slots} value={timeProblem ? null : time} onChange={(t) => go({ time: t, step: 'slot' }, false)} />
            )}
          </Section>
        ) : null}

        {step === 'pay' && date && time && !slots.data && !held && !slots.error ? <CardSkeleton rows={4} /> : null}

        {step === 'pay' && date && time && (slots.data || held || slots.error) ? (
          <>
            {failure ? (
              <div role="alert" className={cn('rounded-card p-5 shadow-tile', ['cancelled', 'pending', 'unavailable', 'holds', 'repriced'].includes(failure.kind) ? 'bg-white' : 'bg-critical-50')}>
                <div className="flex items-start gap-3">
                  <XCircle className={cn('mt-0.5 size-5 shrink-0', ['cancelled', 'pending', 'unavailable', 'holds', 'repriced'].includes(failure.kind) ? 'text-ink-400' : 'text-critical-600')} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="font-display font-bold text-ink-900">{failure.title}</p>
                    <p className="mt-0.5 text-body-sm break-words text-ink-600">{failure.body}</p>
                    {held && !['refunded', 'unavailable', 'holds'].includes(failure.kind) ? (
                      <p className="mt-2 text-caption text-vital-700">
                        Your {clock(time)} slot with {d.name} is held{held.hold.holdExpiresAt ? ` until ${clock(new Date(Date.parse(held.hold.holdExpiresAt) + 5.5 * 3_600_000).toISOString().slice(11, 16))}` : ' for a few minutes'} while you {failure.kind === 'pending' ? 'wait' : 'retry'}.
                      </p>
                    ) : null}
                    {failure.kind === 'holds' ? <OpenHolds onPaid={done} /> : null}
                    {failure.kind === 'refunded' || failure.kind === 'error' ? (
                      <Button variant="secondary" size="sm" className="mt-3" onClick={() => go({ step: 'slot', time: null })}>Choose again</Button>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}
            {paymentsOff && !failure ? (
              <Notice>
                <strong>Online payments aren’t available right now.</strong> Paid consultations can’t be booked on the web until they’re back, so we won’t hold this slot. Please try again later.
              </Notice>
            ) : null}
            <Section title="Who is this consultation for?">
              <MemberPicker value={memberIds} onChange={onMembers} />
            </Section>
            <Section title="Reason for visit" description="Optional. Helps the doctor prepare.">
              <Textarea value={reason} maxLength={500} rows={3} disabled={!!held} onChange={(e) => setReason(e.target.value)} placeholder="Symptoms, how long you’ve had them, anything the doctor should know" aria-label="Reason for visit" />
            </Section>
            {memberIds[0] ? <PendingReportsCard bookingFor={pendingKey(d.code, memberIds[0])} memberId={memberIds[0]} doctorName={d.name} /> : null}
            {followUp || (held && free) ? (
              <p className="flex items-center gap-3 rounded-tile bg-vital-50 px-4 py-3 text-body-sm font-semibold text-vital-700">
                <Sparkles className="size-4 shrink-0" aria-hidden />
                <span className="min-w-0">Free follow-up: you saw {d.name} in the last {rules.freeFollowUpDays} days, so there’s nothing to pay. KDC+ confirms it when you book.</span>
              </p>
            ) : plus && !plus.active && plus.headline > 0 ? (
              <Link href="/my/subscription" className="flex items-center gap-3 rounded-tile bg-gold-50 p-4 ring-1 ring-inset ring-gold-200 transition-colors hover:bg-gold-100/60">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gold-500 text-white"><Sparkles className="size-4" aria-hidden /></span>
                <span className="min-w-0 text-body-sm text-gold-700">
                  <strong>Save {rupees(memberSaving(fee, plus.headline))} on this with KDC+ Plus.</strong> {plus.headline}% off every consultation, plus savings on medicines and lab tests.
                </span>
              </Link>
            ) : bill.discount ? (
              <p className="flex items-center gap-3 rounded-tile bg-vital-50 px-4 py-3 text-body-sm font-semibold text-vital-700">
                <Sparkles className="size-4 shrink-0" aria-hidden />
                Subscriber rate applied · You save {rupees(bill.discount)} on this booking
              </p>
            ) : null}
            {free || new Date(`${date}T${time}:00+05:30`).getTime() - rules.freeCancelMinutes * 60_000 <= now ? null : (
              <p className="flex items-start gap-3 rounded-tile bg-brand-50 px-4 py-3 text-body-sm text-brand-800">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  <strong>Free cancellation until {freeCancelUntil(`${date}T${time}:00+05:30`, rules.freeCancelMinutes)}</strong>
                  <br />
                  Cancel up to {rules.freeCancelMinutes} minutes before the appointment for a full refund to the original payment method.
                </span>
              </p>
            )}
          </>
        ) : null}
      </FlowLayout>
    </div>
  )
}

