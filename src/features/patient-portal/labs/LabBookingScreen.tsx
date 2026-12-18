'use client'
/**
 * Tracking one lab booking (the app's "Track booking"): the five steps on the booking's
 * latest pass, the 4-digit collection code the patient reads to the technician (while it's
 * valid; a locked code says so), a recollection when the lab rejected someone's sample, a
 * missed window, fasting and preparation reminders, the people and tests, the bill, and
 * cancel / reschedule as the server allows (canCancel, canReschedule). Reloads every 20
 * seconds while it's moving and the tab is visible.
 */
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CalendarClock, Check, CheckCircle2, Copy, FileText, Home, Building2, KeyRound, Loader2, Lock, MapPin, RotateCcw, SearchX, UserRound, UtensilsCrossed } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { dateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { num } from '@/services/portal/patient'
import {
  bookingPlace,
  bookingTitle,
  cancelLabBooking,
  CLOSED_TEXT,
  dayParts,
  getLabBooking,
  getTest,
  istDays,
  istTime,
  labSlots,
  labStep,
  labSteps,
  methodText,
  needsFasting,
  rescheduleLabBooking,
  slotText,
  stageCaption,
  stepTimes,
  windowText,
  type LabBooking,
  type LabTestDetail,
  type LabWindow,
} from '@/services/portal/patient-labs'
import { newIdempotencyKey, payFor } from '../checkout'
import { Avatar, CardSkeleton, EmptyState, PageHeader, Section, StatusTimeline, SummaryCard, rupees, type SummaryRow, type TimelineStep } from '../ui/premium'
import { BookingBadge, payText } from './status'
import { LabsTabs } from './ui'

const FINAL = ['report_ready', 'cancelled']
/** Before the sample is taken: fasting and preparation still matter. */
const BEFORE_COLLECTION = ['pending_payment', 'scheduled', 'agent_assigned', 'agent_on_the_way']
const GONE = 'gone' as const
const POLL_MS = 20_000

/** The longest fasting the tests ask for, in hours ("10–12 hours" → 12). */
const fastingHours = (tests: LabTestDetail[]) => Math.max(0, ...tests.filter(needsFasting).map((t) => Math.max(...(t.fasting.match(/\d+/g) ?? ['0']).map(Number))))

export function LabBookingScreen({ code }: { code: string }) {
  const params = useSearchParams()
  const router = useRouter()
  const justBooked = params.get('booked') === '1'
  const fetcher = useCallback(() => getLabBooking(code).catch((e) => (e instanceof ApiError && e.status === 404 ? GONE : Promise.reject(e))), [code])
  const res = useResource(fetcher, code)
  const [fresh, setFresh] = useState<LabBooking | null>(null)
  const loaded = res.data === GONE ? null : res.data
  const b = fresh && fresh.code === code ? fresh : loaded
  const [cancelOpen, setCancelOpen] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)
  const [paying, setPaying] = useState(false)

  // Live: the server's stage, technician and history while the page is open and visible.
  const status = b?.status
  useEffect(() => {
    if (!status || FINAL.includes(status)) return
    let timer: ReturnType<typeof setInterval> | null = null
    const reload = () => void getLabBooking(code).then(setFresh).catch(() => undefined)
    const start = () => {
      if (timer || document.hidden) return
      timer = setInterval(reload, POLL_MS)
    }
    const stop = () => {
      if (timer) clearInterval(timer)
      timer = null
    }
    const onVisibility = () => {
      if (document.hidden) stop()
      else {
        reload()
        start()
      }
    }
    start()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [code, status])

  // The tests' preparation (fasting, what to avoid) for the reminders.
  const testCodes = useMemo(() => [...new Set((b?.people ?? []).flatMap((p) => p.tests.map((t) => t.code)))].sort().join(','), [b?.people])
  const loadPrep = useCallback(() => (testCodes ? Promise.all(testCodes.split(',').map((c) => getTest(c).catch(() => null))) : Promise.resolve([])), [testCodes])
  const prep = useResource(loadPrep, testCodes)

  if (res.data === GONE)
    return (
      <div className="space-y-5">
        <LabsTabs />
        <EmptyState icon={<SearchX />} title="Booking not found" body="This booking doesn’t exist or isn’t on your account. Check the link, or find it in your bookings." action={<Button asChild className="shadow-cta"><Link href="/my/lab-tests/bookings">My lab bookings</Link></Button>} />
      </div>
    )
  if (res.error && !b) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!b)
    return (
      <div className="space-y-5">
        <LabsTabs />
        <div className="h-[132px] animate-pulse rounded-card bg-ink-100/60" />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <CardSkeleton rows={5} className="h-80" />
          <CardSkeleton rows={4} />
        </div>
      </div>
    )

  const cancelled = b.status === 'cancelled'
  const step = labStep(b.status)
  const finished = b.status === 'report_ready'
  const times = stepTimes(b)
  const home = b.method === 'home_collection'
  const tech = b.technician?.name ?? ''
  const people = b.people.filter((p) => !p.dropped)
  const reports = people.map((p) => p.report).filter((r): r is NonNullable<typeof r> => Boolean(r))
  const recollection = b.recollection ?? null
  const missed = Boolean(b.missed) && !cancelled
  const beforeCollection = BEFORE_COLLECTION.includes(b.status) && !cancelled
  const tests = (prep.data ?? []).filter((t): t is LabTestDetail => Boolean(t))
  const fastHours = fastingHours(tests)
  // One test that needs fasting overrules another's "no fasting needed".
  const prepPoints = [...new Set(tests.flatMap((t) => (t.prep?.length ? t.prep : needsFasting(t) ? [`Fast for ${t.fasting} before the sample is drawn. Water is permitted.`] : [])))].filter((x) => !fastHours || !/no fasting/i.test(x))
  const fastFrom = fastHours ? new Date(new Date(b.slot.startsAt).getTime() - fastHours * 3_600_000) : null
  const labels = labSteps(b.method)
  // For a lab visit "scheduled" sits on step 1 (go to the lab), not step 0.
  const shownStep = !home && b.status === 'scheduled' && !cancelled ? 1 : step
  const stateOf = (i: number): TimelineStep['state'] => (cancelled ? (i <= step ? 'done' : 'todo') : finished || i < shownStep ? 'done' : i === shownStep ? 'current' : 'todo')
  const at = (i: number) => (times[i] ? dateTime(times[i]) : undefined)
  const collected = step >= 2
  const planned: TimelineStep[] = [
    { label: recollection ? 'Recollection booked' : labels[0], detail: recollection ? `${recollection.people.map((p) => p.name).join(', ') || 'Your sample'} · ${recollection.reason ?? 'sample couldn’t be used'}` : `${b.lab.name} · ${methodText(b.method)}`, at: at(0), state: stateOf(0) },
    {
      label: labels[1],
      detail: home
        ? b.status === 'agent_on_the_way'
          ? `${tech || 'The technician'} is on the way`
          : b.status === 'collecting'
            ? `${tech || 'The technician'} is collecting the samples`
            : tech
              ? `${tech} will collect your sample`
              : 'A technician will be assigned before your slot'
        : `Show your booking ID at the desk · ${slotText(b)}`,
      at: at(1),
      state: stateOf(1),
    },
    { label: labels[2], detail: collected ? (home ? 'Your samples are on their way to the lab' : 'Sample taken at the lab') : `${home ? 'Collection' : 'Visit'} scheduled for ${slotText(b)}`, at: at(2), state: stateOf(2) },
    { label: labels[3], detail: 'Analysis and pathologist review', at: at(3), state: stateOf(3) },
    {
      label: labels[4],
      detail: finished ? (
        <span className="flex flex-wrap gap-x-3">
          {reports.map((r, i) => (
            <Link key={r.code} href={`/my/reports/${encodeURIComponent(r.code)}`} className="font-semibold text-brand-700 hover:underline">
              View report{reports.length > 1 ? ` ${i + 1}` : ''} →
            </Link>
          ))}
        </span>
      ) : (
        'We’ll notify you when it’s ready'
      ),
      at: at(4),
      state: stateOf(4),
    },
  ]
  // A cancelled booking keeps the steps it reached; the rest won't happen, so they say so instead of a schedule or a promise.
  const reached = cancelled ? Math.max(0, ...times.map((t, i) => (t ? i : 0))) : 0
  const steps: TimelineStep[] = cancelled
    ? planned.map((s, i) =>
        i <= reached
          ? { ...s, detail: i === 0 ? s.detail : undefined, state: 'done' }
          : i === reached + 1
            ? { label: s.label, detail: `Cancelled${b.cancellation?.at ? ` on ${dateTime(b.cancellation.at)}` : ''}: this won’t happen`, state: 'failed' }
            : { label: s.label, detail: 'Won’t happen: the booking was cancelled', state: 'todo' },
      )
    : planned
  const headline = cancelled
    ? 'Booking cancelled'
    : finished
      ? 'Report ready'
      : missed
        ? `${home ? 'Collection' : 'Lab visit'} window passed`
        : b.status === 'agent_on_the_way'
          ? 'Technician on the way'
          : b.status === 'collecting'
            ? 'Collecting samples now'
            : b.status === 'sample_collected'
              ? home
                ? 'Sample collected'
                : 'Sample taken at the lab'
              : b.status === 'processing'
                ? `Processing at ${b.lab.name}`
                : `${recollection ? 'Recollection' : home ? 'Collection' : 'Lab visit'} on ${dayParts(b.slot.date).long}`
  const subline = cancelled ? (b.cancellation?.reason ?? 'This booking was cancelled.') : collected ? b.lab.name : [slotText(b).split(' · ')[1], home ? tech : b.lab.name].filter(Boolean).join(' · ')

  const bill: SummaryRow[] = [
    { label: 'Tests', value: rupees(b.bill.subtotal) },
    ...(num(b.bill.visitDiscount) ? [{ label: 'Lab visit discount', value: `−${rupees(b.bill.visitDiscount)}`, tone: 'saving' as const }] : []),
    ...(num(b.bill.memberSaving) ? [{ label: 'KDC+ Plus savings', value: `−${rupees(b.bill.memberSaving)}`, tone: 'saving' as const }] : []),
    ...(home ? [{ label: 'Home collection', value: num(b.bill.homeFee) ? rupees(b.bill.homeFee) : 'Free', tone: num(b.bill.homeFee) ? undefined : ('saving' as const) }] : []),
  ]

  // For a person added at the door; the bill's total doesn't include it.
  const cashDue = cancelled && !b.bill.cashDueCollected ? 0 : num(b.bill.cashDue)

  // Why the patient can't change the booking themselves (when they can't).
  const lockedNote = cancelled
    ? b.cancellation?.refundAmount && num(b.cancellation.refundAmount)
      ? b.paymentType === 'cash'
        ? `${rupees(b.cancellation.refundAmount)} you paid in cash is being returned. Our team will contact you.`
        : `${rupees(b.cancellation.refundAmount)} refunded to the original payment method.`
      : undefined
    : finished || b.canCancel || b.canReschedule
      ? undefined
      : recollection
        ? 'Your sample is being collected again. Contact support to change this booking.'
        : b.status === 'agent_on_the_way'
          ? 'The technician is on the way. Contact support to change this booking.'
          : b.status === 'collecting'
            ? 'Your samples are being collected. Contact support for help with this booking.'
            : collected
              ? 'Your sample is at the lab. Contact support for help with this booking.'
              : reports.length
                ? 'Part of this booking is already at the lab. Contact support to change it.'
                : 'Contact support to change this booking.'

  async function completePayment() {
    if (paying || !b) return
    setPaying(true)
    try {
      const keyName = `kdc-pay-${b.code}`
      let key: string | null = null
      try {
        key = sessionStorage.getItem(keyName)
      } catch {}
      if (!key) {
        key = newIdempotencyKey()
        try {
          sessionStorage.setItem(keyName, key)
        } catch {}
      }
      const r = await payFor(b.code, key)
      if (r.status === 'paid') toast.success('Payment received. Your booking is confirmed.')
      else if (r.status === 'cancelled') toast.info('Payment cancelled. Nothing was charged.')
      else if (r.status === 'pending') toast.info('Your bank hasn’t confirmed the payment yet.')
      else toast.error(r.reason)
      setFresh(await getLabBooking(b.code))
    } catch (e) {
      toast.error(e instanceof ApiError && e.status === 503 ? 'Online payment isn’t available right now. Please try again later.' : errorText(e))
    } finally {
      setPaying(false)
    }
  }

  return (
    <div className="space-y-5">
      <LabsTabs />
      <PageHeader title={bookingTitle(b)} subtitle={`Booking ID ${b.code}`} back={{ href: '/my/lab-tests/bookings', label: 'My bookings' }} badge={<BookingBadge b={b} />} />

      {justBooked && !cancelled ? (
        <div className="flex items-start gap-3 rounded-card bg-vital-50 p-5 ring-1 ring-vital-100" role="status">
          <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-vital-600" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-display text-title-sm font-bold text-vital-700">{b.paymentRequired ? 'Booking held' : 'Test booked'}</p>
            <p className="text-body-sm text-vital-700/90">
              {b.paymentRequired ? 'Complete the payment to confirm your slot.' : home ? `${tech ? `${tech} will collect your samples.` : 'We’ll assign a technician before your slot.'} Keep the collection code handy.` : 'Visit the lab in your slot. Show your booking ID at the desk.'}
            </p>
          </div>
          <button type="button" className="text-caption font-semibold text-vital-700 hover:underline" onClick={() => router.replace(`/my/lab-tests/bookings/${encodeURIComponent(b.code)}`, { scroll: false })}>
            Dismiss
          </button>
        </div>
      ) : null}

      {/* The app's dark tracking card */}
      <section className="rounded-card bg-gradient-to-br from-brand-900 via-brand-800 to-brand-600 p-5 text-white shadow-lift sm:p-6">
        <div className="flex items-center gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-tile bg-white/15 ring-1 ring-white/20 ring-inset">{home ? <Home className="size-5" /> : <Building2 className="size-5" />}</span>
          <div className="min-w-0">
            <p className="font-display text-title-sm font-bold">{headline}</p>
            <p className="text-body-sm text-white/70">{subline}</p>
          </div>
        </div>
        {!cancelled ? (
          <>
            <div className="mt-4 flex gap-1.5" aria-hidden>
              {labels.map((_, i) => (
                <span key={i} className={cn('h-1 flex-1 rounded-full', i <= shownStep ? 'bg-white/90' : 'bg-white/25')} />
              ))}
            </div>
            <p className="mt-2 text-caption text-white/65">
              Step {shownStep + 1} of 5 · {stageCaption(b)}
            </p>
          </>
        ) : null}
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="min-w-0 space-y-5">
          {recollection ? (
            <section className="flex items-start gap-3 rounded-card bg-caution-50 p-5 ring-1 ring-caution-100" role="status">
              <RotateCcw className="mt-0.5 size-5 shrink-0 text-caution-700" aria-hidden />
              <div className="min-w-0 text-caution-700">
                <p className="font-semibold">A sample needs to be collected again</p>
                <p className="text-body-sm">
                  The lab couldn’t use {recollection.people.length ? recollection.people.map((p) => `${p.name}’s`).join(' and ') : 'a'} sample{recollection.reason ? ` (${recollection.reason.toLowerCase()})` : ''}. {home ? 'A technician will collect it again' : 'Please visit the lab again'} on {slotText({ slot: recollection.slot })}, at no extra charge.
                  {people.some((p) => p.report && p.sample !== 'rejected') ? ' Everyone else’s tests carry on at the lab.' : ''}
                </p>
              </div>
            </section>
          ) : null}

          {missed ? (
            <section className="flex flex-wrap items-start gap-3 rounded-card bg-caution-50 p-5 ring-1 ring-caution-100" role="status">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-caution-700" aria-hidden />
              <div className="min-w-0 flex-1 text-caution-700">
                <p className="font-semibold">{home ? 'Your collection window has passed' : 'Your visit window has passed'}</p>
                <p className="text-body-sm">
                  {home ? `The collection planned for ${slotText(b)} didn’t happen.` : `We didn’t see you at the lab during ${slotText(b)}.`} {b.canReschedule ? 'Pick a new slot, or contact support.' : 'Contact support to book a new slot.'}
                </p>
              </div>
              {b.canReschedule ? (
                <Button variant="secondary" onClick={() => setMoveOpen(true)}>
                  <CalendarClock />
                  Pick a new slot
                </Button>
              ) : null}
            </section>
          ) : null}

          {b.codeLocked && !cancelled ? (
            <section className="flex items-start gap-3 rounded-card bg-white p-5 shadow-card ring-2 ring-caution-100" role="status">
              <Lock className="mt-0.5 size-5 shrink-0 text-caution-700" aria-hidden />
              <div className="min-w-0">
                <p className="font-display text-title-sm font-bold text-ink-900">Collection code locked</p>
                <p className="mt-1 text-body-sm text-ink-600">Too many wrong codes were entered. Our operations team will issue a new code; it appears here as soon as they do.</p>
              </div>
            </section>
          ) : b.collectionCode && !cancelled && !finished && !missed ? (
            <CollectionCode value={b.collectionCode} />
          ) : null}

          {beforeCollection && !missed && fastFrom ? (
            <section className="flex items-start gap-3 rounded-card bg-caution-50 p-5 ring-1 ring-caution-100">
              <UtensilsCrossed className="mt-0.5 size-5 shrink-0 text-caution-700" aria-hidden />
              <div className="min-w-0 text-caution-700">
                <p className="font-semibold">Fasting required from {istTime(fastFrom.toISOString())}, {dayParts(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(fastFrom)).long}</p>
                <p className="text-body-sm">Water is permitted. Avoid tea, coffee and food until the sample is drawn; ask your doctor about regular medicines.</p>
              </div>
            </section>
          ) : null}

          {b.paymentRequired ? (
            <section className="flex flex-wrap items-center gap-4 rounded-card bg-caution-50 p-5 ring-1 ring-caution-100">
              <AlertTriangle className="size-5 shrink-0 text-caution-700" aria-hidden />
              <div className="min-w-0 flex-1 text-caution-700">
                <p className="font-semibold">Payment pending</p>
                <p className="text-body-sm">{b.holdExpiresAt ? `Your slot is held until ${dateTime(b.holdExpiresAt)}. Pay to confirm it.` : 'Pay to confirm your slot.'}</p>
              </div>
              <Button className="shadow-cta" onClick={() => void completePayment()} disabled={paying}>
                {paying ? <Loader2 className="animate-spin" /> : null}
                Pay {rupees(b.bill.total)}
              </Button>
            </section>
          ) : null}

          {(justBooked || beforeCollection) && !missed && prepPoints.length ? (
            <section className="rounded-card bg-caution-50 p-5 sm:p-6">
              <h2 className="flex items-center gap-2 font-display text-title-sm font-bold text-caution-700">
                <AlertTriangle className="size-4" aria-hidden />
                {home ? 'Before your collection' : 'Before your visit'}
              </h2>
              <ul className="mt-3 space-y-2 text-body-sm text-caution-700/90">
                {prepPoints.map((p) => (
                  <li key={p} className="flex gap-2.5">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-caution-600" />
                    {p}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <Section title="Tracking">
            <StatusTimeline steps={steps} />
          </Section>

          {home && tech && step >= 1 && !cancelled ? (
            <Section title="Your technician">
              <div className="flex items-center gap-3">
                <Avatar name={tech} />
                <div className="min-w-0">
                  <p className="font-semibold text-ink-900">{tech}</p>
                  <p className="text-caption text-ink-500">Phlebotomist · ID {b.technician?.id}</p>
                </div>
                <span className="ml-auto text-caption text-ink-400">{b.status === 'agent_on_the_way' ? 'On the way' : b.status === 'collecting' ? 'Collecting now' : step >= 2 ? 'Sample collected' : 'Assigned'}</span>
              </div>
            </Section>
          ) : null}

          <Section title="Who’s being tested">
            <ul className="divide-y divide-ink-100">
              {people.map((p) => {
                const again = recollection?.people.find((x) => x.id === p.id)
                return (
                  <li key={p.id} className="flex flex-wrap items-start gap-3 py-3 first:pt-0 last:pb-0">
                    <UserRound className="mt-0.5 size-4 shrink-0 text-ink-400" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-ink-900">{p.name}{p.addedByAgent ? <span className="ml-2 text-caption font-semibold text-caution-700">Added at the visit</span> : null}</p>
                      <p className="text-caption text-ink-500">{p.tests.map((t) => t.name).join(', ')}</p>
                      {again || p.sample === 'rejected' ? (
                        <p className="mt-1 inline-flex items-center gap-1 text-caption font-semibold text-caution-700">
                          <RotateCcw className="size-3.5" aria-hidden />
                          Sample to be collected again{again?.reason ? ` · ${again.reason}` : ''}
                        </p>
                      ) : recollection && p.sample === 'collected' ? (
                        <p className="mt-1 text-caption text-vital-700">Sample collected · at the lab</p>
                      ) : null}
                    </div>
                    {p.report ? (
                      p.report.status === 'ready' ? (
                        <Link href={`/my/reports/${encodeURIComponent(p.report.code)}`} className="inline-flex items-center gap-1 text-body-sm font-semibold text-brand-700 hover:underline">
                          <FileText className="size-4" aria-hidden />
                          View report
                        </Link>
                      ) : again ? null : (
                        <Link href={`/my/reports/${encodeURIComponent(p.report.code)}`} className="text-caption text-ink-500 hover:underline">
                          Report processing
                        </Link>
                      )
                    ) : null}
                  </li>
                )
              })}
            </ul>
          </Section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20">
          <SummaryCard
            title="Booking details"
            lead={
              <ul className="space-y-2 text-body-sm text-ink-600">
                <li className="flex gap-2"><Building2 className="mt-0.5 size-4 shrink-0 text-ink-400" aria-hidden />{b.lab.name}</li>
                <li className="flex gap-2"><CalendarClock className="mt-0.5 size-4 shrink-0 text-ink-400" aria-hidden />{slotText(b)}</li>
                <li className="flex gap-2"><MapPin className="mt-0.5 size-4 shrink-0 text-ink-400" aria-hidden />{bookingPlace(b) || methodText(b.method)}</li>
              </ul>
            }
            rows={bill}
            total={b.bill.total}
            // A cancelled booking that was never paid: the total is what it would have cost, not a charge.
            totalLabel={payText(b) === 'Not charged' ? 'Booking total' : payText(b)}
            action={
              b.canCancel || b.canReschedule ? (
                <div className="grid gap-2">
                  {b.canReschedule ? (
                    <Button variant="secondary" onClick={() => setMoveOpen(true)}>
                      <CalendarClock />
                      Reschedule
                    </Button>
                  ) : null}
                  {b.canCancel ? (
                    <Button variant="destructive-soft" onClick={() => setCancelOpen(true)}>
                      Cancel booking
                    </Button>
                  ) : null}
                </div>
              ) : undefined
            }
            note={payText(b) === 'Not charged' ? 'Cancelled: nothing was charged for this booking.' : lockedNote}
          />
          {cashDue > 0 ? (
            <div className="flex items-baseline justify-between gap-3 rounded-card bg-white p-5 shadow-card">
              <div className="min-w-0">
                <p className="text-body-sm font-semibold text-ink-900">Added at the visit</p>
                <p className="text-caption text-ink-500">{b.bill.cashDueCollected ? 'Paid at collection' : `Pay the technician${num(b.bill.cashDueOutstanding) > 0 ? ` ${rupees(b.bill.cashDueOutstanding)}` : ''}`} · not part of the total above</p>
              </div>
              <span className="tnum font-display text-title-sm font-extrabold text-ink-900">{rupees(cashDue)}</span>
            </div>
          ) : null}
        </aside>
      </div>

      <CancelDialog open={cancelOpen} onOpenChange={setCancelOpen} b={b} onDone={(x) => setFresh(x)} />
      {b.canReschedule ? <RescheduleDialog open={moveOpen} onOpenChange={setMoveOpen} b={b} onDone={(x) => setFresh(x)} /> : null}
    </div>
  )
}

/** The 4-digit code, big and clear, with copy. */
function CollectionCode({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error('Couldn’t copy. Read the code from the screen.')
    }
  }
  return (
    <section className="rounded-card bg-white p-5 shadow-card ring-2 ring-brand-100 sm:p-6" aria-labelledby="collection-code">
      <div className="flex flex-wrap items-center gap-5">
        <div className="min-w-[min(100%,240px)] flex-1">
          <p id="collection-code" className="flex items-center gap-2 font-display text-title-sm font-bold text-ink-900">
            <KeyRound className="size-4 text-brand-600" aria-hidden />
            Collection code
          </p>
          <p className="mt-1 text-body-sm text-ink-500">Read the collection code out to the technician when they arrive.</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="flex gap-2" aria-label={`Collection code ${value.split('').join(' ')}`} role="text">
            {value.split('').map((d, i) => (
              <span key={i} aria-hidden className="grid h-16 w-12 place-items-center rounded-tile bg-brand-50 font-display text-[34px] font-extrabold text-brand-800 tabular-nums ring-1 ring-brand-100 ring-inset">
                {d}
              </span>
            ))}
          </span>
          <Button variant="secondary" size="icon" aria-label={copied ? 'Copied' : 'Copy code'} onClick={() => void copy()}>
            {copied ? <Check className="text-vital-600" /> : <Copy />}
          </Button>
        </div>
      </div>
    </section>
  )
}

/** What cancelling says about money: the server's refund quote (cash collected at the door included), not the payment type. */
function cancelMoneyText(b: Pick<LabBooking, 'cancelRefund' | 'paymentStatus' | 'paymentType' | 'bill'>) {
  const refund = b.cancelRefund !== undefined && b.cancelRefund !== null ? num(b.cancelRefund) : ['paid', 'partially_refunded'].includes(b.paymentStatus) ? num(b.bill.total) : 0
  if (refund > 0) return b.paymentType === 'cash' ? `${rupees(refund)} you paid in cash will be refunded. Our team will contact you to return it.` : `${rupees(refund)} will be refunded to the original payment method within 3–5 working days.`
  return 'Nothing has been charged.'
}

function CancelDialog({ open, onOpenChange, b, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; b: LabBooking; onDone: (b: LabBooking) => void }) {
  const [busy, setBusy] = useState(false)
  const home = b.method === 'home_collection'
  const tech = home ? b.technician?.name : null
  const confirm = async () => {
    if (busy) return
    setBusy(true)
    try {
      const x = await cancelLabBooking(b.code, 'Patient request')
      onDone(x)
      onOpenChange(false)
      const back = num(x.cancellation?.refundAmount ?? 0)
      toast.success('Booking cancelled', { description: back > 0 ? `${rupees(back)} refund is on its way` : undefined })
    } catch (e) {
      toast.error(errorText(e) || 'We could not cancel this booking. Please try again.')
      // The booking may have moved on (technician set off, already cancelled): show where it is now.
      void getLabBooking(b.code).then(onDone).catch(() => undefined)
      onOpenChange(false)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent title={home ? 'Cancel this collection?' : 'Cancel this lab visit?'} description={`${tech ? `${tech} is assigned for ${dayParts(b.slot.date).long}. ` : ''}${cancelMoneyText(b)}`}>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            Keep my booking
          </Button>
          <Button variant="destructive" onClick={() => void confirm()} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            Yes, cancel booking
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function RescheduleDialog({ open, onOpenChange, b, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; b: LabBooking; onDone: (b: LabBooking) => void }) {
  const days = useMemo(() => istDays(7), [])
  const [date, setDate] = useState(days[0])
  const [win, setWin] = useState<LabWindow | null>(null)
  const [busy, setBusy] = useState(false)
  const lab = b.lab.code
  const fetcher = useCallback(() => (open ? labSlots(lab, date) : Promise.resolve(null)), [open, lab, date])
  const res = useResource(fetcher, `${open}|${date}`)
  const busyRef = useRef(false)
  const confirm = async () => {
    if (!win || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      const x = await rescheduleLabBooking(b.code, win.startsAt)
      onDone(x)
      onOpenChange(false)
      setWin(null)
      toast.success('Booking rescheduled', { description: `${dayParts(date).long}, ${windowText(win.time)}` })
    } catch (e) {
      toast.error(errorText(e))
      res.reload()
      // No longer reschedulable (technician set off, limit reached): show the booking as it is now.
      void getLabBooking(b.code).then(onDone).catch(() => undefined)
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent title={b.method === 'lab_visit' ? 'Reschedule lab visit' : 'Reschedule collection'} description={`Now: ${slotText(b)}`} className="max-w-xl">
        <DialogBody>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-7" role="radiogroup" aria-label="Date">
            {days.map((d, i) => {
              const p = dayParts(d)
              const on = d === date
              return (
                <button key={d} type="button" role="radio" aria-checked={on} onClick={() => { setDate(d); setWin(null) }} className={cn('flex flex-col items-center rounded-tile py-2 ring-1 ring-inset', on ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink-800 ring-ink-100 hover:bg-brand-50/50')}>
                  <span className={cn('text-micro font-semibold uppercase', on ? 'text-white/80' : 'text-ink-400')}>{i === 0 ? 'Today' : p.dow}</span>
                  <span className="font-display text-body font-extrabold">{p.day}</span>
                </button>
              )
            })}
          </div>
          <div className="mt-4 min-h-[112px]">
            {res.error ? (
              <p className="text-body-sm text-critical-700">{res.error}</p>
            ) : res.loading || !res.data ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-10 animate-pulse rounded-full bg-ink-50" />)}</div>
            ) : res.data.blackout ? (
              <p className="rounded-tile bg-ink-50 p-3 text-body-sm text-ink-600">The lab is closed on {dayParts(date).long} ({res.data.blackout}). Choose another day.</p>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Window">
                {res.data.windows.map((w) => {
                  const current = w.startsAt === b.slot.startsAt
                  const on = win?.startsAt === w.startsAt
                  return (
                    <button key={w.time} type="button" role="radio" aria-checked={on} disabled={!w.available || current} onClick={() => setWin(w)} className={cn('h-10 rounded-full px-2 text-caption font-semibold ring-1 ring-inset disabled:cursor-not-allowed disabled:bg-ink-50 disabled:text-ink-300 disabled:ring-ink-50', on ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink-800 ring-ink-100 hover:ring-brand-300')}>
                      {windowText(w.time)}
                      {current ? ' · Current' : !w.available && w.closed ? ` · ${CLOSED_TEXT[w.closed]}` : ''}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
          <p className="mt-3 text-caption text-ink-400">
            {b.reschedulesLeft !== undefined ? `${b.reschedulesLeft} ${b.reschedulesLeft === 1 ? 'reschedule' : 'reschedules'} left. ` : ''}
            {b.method === 'lab_visit' ? 'You can reschedule a booking twice, before your visit.' : 'You can reschedule a booking twice, until the technician sets off.'}
          </p>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            Keep current slot
          </Button>
          <Button onClick={() => void confirm()} disabled={!win || busy}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            Move to this slot
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
