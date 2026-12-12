'use client'
import { useEffect, useState } from 'react'
import { AlertTriangle, BadgeCheck, Check, Clock4, ImageOff, Lock, Undo2 } from 'lucide-react'
import { StatusBadge, statusLabel, type Tone } from '@/components/data/primitives'
import { Skeleton } from '@/components/ui/skeleton'
import { errorText } from '@/lib/api/errors'
import { date, dateTime, rupee, time } from '@/lib/format'
import { cn } from '@/lib/utils'
import { MAX_CODE_ATTEMPTS, MAX_DELIVERY_ATTEMPTS, declineLabel, failureLabel, type DeliveryAttempt, type OrderDecline, type OrderOps } from '@/services/portal/delivery'

/**
 * Wave 2 order read-outs shared by the Partner portal and the admin console: the status
 * badge for the new statuses, SLA chips with a live countdown, the fulfilment timeline,
 * decline history, delivery attempts, the delivery-code state and the proof photo.
 */

const TONE: Record<string, Tone> = { delivery_failed: 'danger', returned: 'neutral' }
const LABEL: Record<string, string> = { delivery_failed: 'Delivery failed', returned: 'Returned to store' }

/** The order status, with the Wave 2 statuses' own tone and words. */
export function OrderStatusBadge({ status, pickup, cancelReason }: { status: string; pickup?: boolean; cancelReason?: string }) {
  // A store-pickup order "out for delivery" is waiting at the counter; "delivered" is collected; cancelled "Not collected: …" was never picked up.
  const label = pickup && status === 'out_for_delivery' ? 'Ready for pickup' : pickup && status === 'delivered' ? 'Collected' : pickup && status === 'cancelled' && cancelReason?.startsWith('Not collected') ? 'Not collected' : (LABEL[status] ?? statusLabel(status))
  return <StatusBadge status={status} tone={TONE[status]} label={label} />
}

/** Re-renders every `ms` so countdowns move. */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

const minutes = (ms: number) => Math.max(0, Math.round(ms / 60_000))
export function duration(ms: number) {
  const m = minutes(Math.abs(ms))
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`
}

type SlaView = { label: string; detail: string; tone: 'late' | 'soon' | 'ok' }

const PRE_PACK = ['placed', 'confirmed']

/** What the SLA says now: late, accept by, or pack by. Nothing once packed (or not assigned). */
export function slaView(o: { status: string; ops: OrderOps }, now: number): SlaView | null {
  const s = o.ops.sla
  // Handed back: no pharmacy, so no clock until KDC+ reassigns it.
  // Never assigned: no pharmacy clock either (the server's SLA and Late queue skip it; the Unassigned queue shows it).
  if (!s || !PRE_PACK.includes(o.status) || o.ops.handedBackAt || !o.ops.timeline.assignedAt) return null
  const deadline = !o.ops.accepted && s.acceptBy ? { at: s.acceptBy, what: 'Accept' } : s.packBy ? { at: s.packBy, what: 'Pack' } : null
  if (s.late) return { label: 'Late', detail: s.lateLabel ?? 'Past its deadline', tone: 'late' }
  if (!deadline) return null
  const left = new Date(deadline.at).getTime() - now
  if (left <= 0) return { label: 'Late', detail: deadline.what === 'Accept' ? 'Not accepted in time' : 'Not packed in time', tone: 'late' }
  return { label: `${deadline.what} by ${time(deadline.at)}`, detail: `${duration(left)} left`, tone: left <= 5 * 60_000 ? 'soon' : 'ok' }
}

const CHIP = { late: 'bg-critical-50 text-critical-700 ring-critical-200', soon: 'bg-caution-50 text-caution-700 ring-caution-200', ok: 'bg-white text-ink-600 ring-ink-100' }

/** The SLA chip for lists and the detail header (`full` adds the countdown or the reason). */
export function SlaChip({ order, full }: { order: { status: string; ops: OrderOps }; full?: boolean }) {
  const now = useNow()
  const v = slaView(order, now)
  if (!v) return null
  const Icon = v.tone === 'late' ? AlertTriangle : Clock4
  return (
    <span title={`${v.label} · ${v.detail}`} className={cn('tnum inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-chip px-2 text-caption font-medium ring-1 ring-inset', CHIP[v.tone])}>
      <Icon className="size-3.5" aria-hidden />
      {v.label}
      {full || v.tone !== 'ok' ? <span className="font-normal opacity-80">· {v.detail}</span> : null}
    </span>
  )
}

/** "Handed back" (admin queue) chip. */
export function HandedBackChip({ at }: { at: string | null }) {
  if (!at) return null
  return (
    <span title={`Handed back ${dateTime(at)}`} className="inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-chip bg-caution-50 px-2 text-caption font-medium text-caution-700 ring-1 ring-inset ring-caution-200">
      <Undo2 className="size-3.5" aria-hidden />
      Handed back
    </span>
  )
}

/* ---------------------------------------------------------------- KDC+ delivery agents (fleet) */

/** "KDC+ agent" chip (with the agent code) for an order a KDC+ delivery agent rides. */
export function FleetChip({ code, className }: { code?: string | null; className?: string }) {
  return (
    <span title={code ? `KDC+ delivery agent ${code}` : 'KDC+ delivery agent'} className={cn('tnum inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-chip bg-vital-50 px-2 text-caption font-medium text-vital-700 ring-1 ring-inset ring-vital-200', className)}>
      <BadgeCheck className="size-3.5" aria-hidden />
      KDC+ agent{code ? <span className="font-normal opacity-80">· {code}</span> : null}
    </span>
  )
}

/** Who has the order: "Delivering: KDC+ agent Bala" or the staff/outside rider. Null when nobody yet. */
export function RiderLine({ ops, status, showMobile = true }: { ops: OrderOps; status: string; showMobile?: boolean }) {
  if (!ops.rider) return null
  const fleet = ops.riderKind === 'fleet'
  const verb = status === 'out_for_delivery' ? 'Delivering' : status === 'delivery_failed' ? 'Bringing it back' : 'Rider'
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <span className="text-ink-700">
        {verb}: {fleet ? 'KDC+ agent ' : ''}<span className="font-medium text-ink-800">{ops.rider.name}</span>
        {showMobile && ops.rider.mobile ? <span className="tnum text-ink-400"> · +91 {ops.rider.mobile}</span> : null}
      </span>
      {fleet ? <FleetChip code={ops.fleetAgent?.code} /> : null}
      {fleet && status === 'out_for_delivery' ? <span className="text-caption text-ink-400">{ops.delivery.pickedUpAt ? `picked up ${time(ops.delivery.pickedUpAt)}` : 'not picked up yet'}</span> : null}
    </span>
  )
}

/** The COD cash line: held by the KDC+ agent (KDC+ settles it), or the store's own rider / hand-in. */
export function cashText(ops: OrderOps, ownRiderWord = 'not handed in yet'): string | null {
  const c = ops.cash
  if (!c) return null
  const amount = rupee(c.collectedPaise / 100)
  if (c.heldBy === 'kdc_agent') {
    const a = c.agent ?? ops.fleetAgent
    return `${amount} held by KDC+ agent${a ? ` ${a.name} (${a.code})` : ''} · KDC+ settles it with the pharmacy`
  }
  return `${amount}${c.handedIn ? ` · handed in${c.handin ? ` (${c.handin.code})` : ''}` : ` · ${ownRiderWord}`}`
}

/* ---------------------------------------------------------------- timeline */

interface Step {
  label: string
  at: string | null
  /** A deadline to show while this step is still to come. */
  due?: string | null
  state: 'done' | 'current' | 'todo' | 'failed'
  note?: string | null
}

/** The fulfilment stages, with times, deadlines and where it ended. */
export function OrderTimeline({ order }: { order: { status: string; placedAt: string; ops: OrderOps; cancelReason?: string } }) {
  const { timeline: t, sla, accepted } = order.ops
  const s = order.status
  const failed = s === 'delivery_failed' || s === 'returned'
  const lastFail = [...order.ops.deliveryAttempts].reverse().find((a) => a.outcome === 'failed')
  const raw: Omit<Step, 'state'>[] = [
    { label: 'Placed', at: order.placedAt },
    { label: 'Assigned to the pharmacy', at: t.assignedAt },
    { label: 'Accepted', at: t.acceptedAt ?? (accepted ? t.assignedAt : null), due: sla?.acceptBy },
    { label: 'Packed', at: t.packedAt, due: sla?.packBy },
    { label: 'Out for delivery', at: t.dispatchedAt, note: order.ops.delivery.attempts > 1 ? `Attempt ${order.ops.delivery.attempts} of ${MAX_DELIVERY_ATTEMPTS}` : null },
  ]
  const steps: Step[] = raw.map((r) => ({ ...r, state: r.at ? 'done' : 'todo' }))
  if (s === 'cancelled') steps.push({ label: 'Cancelled', at: null, state: 'failed', note: order.cancelReason })
  else if (failed) {
    steps.push({ label: 'Delivery attempt failed', at: lastFail?.endedAt ?? null, state: s === 'delivery_failed' ? 'current' : 'failed', note: lastFail ? [failureLabel(lastFail.failureReason), lastFail.note].filter(Boolean).join(' · ') : null })
    if (s === 'returned') steps.push({ label: 'Returned to store', at: null, state: 'failed', note: order.cancelReason })
  } else steps.push({ label: 'Delivered', at: t.deliveredAt, state: t.deliveredAt ? 'done' : 'todo' })
  // The first step not done yet (in a live order) is the current one.
  const live = !['cancelled', 'returned', 'delivered', 'delivery_failed'].includes(s)
  const first = steps.findIndex((x) => x.state === 'todo')
  if (live && first >= 0) steps[first].state = 'current'
  return (
    <ol className="relative space-y-3">
      {steps.map((x, i) => (
        <li key={x.label} className="relative flex gap-3">
          {i < steps.length - 1 ? <span className={cn('absolute top-5 left-[9px] h-[calc(100%-4px)] w-px', x.state === 'done' ? 'bg-vital-200' : 'bg-ink-100')} aria-hidden /> : null}
          <span
            className={cn(
              'relative z-[1] mt-0.5 grid size-[19px] shrink-0 place-items-center rounded-full ring-2 ring-white',
              x.state === 'done' ? 'bg-vital-600 text-white' : x.state === 'current' ? 'bg-brand-600 text-white' : x.state === 'failed' ? 'bg-critical-600 text-white' : 'bg-ink-100',
            )}
            aria-hidden
          >
            {x.state === 'done' ? <Check className="size-3" strokeWidth={3} /> : x.state === 'failed' ? <AlertTriangle className="size-3" /> : x.state === 'current' ? <span className="size-1.5 rounded-full bg-white" /> : null}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className={cn('text-body-sm', x.state === 'todo' ? 'text-ink-400' : 'font-medium text-ink-800')}>{x.label}</span>
              <span className="tnum text-caption text-ink-400">{x.at ? dateTime(x.at) : x.due && x.state !== 'done' ? `Due ${dateTime(x.due)}` : ''}</span>
            </div>
            {x.note ? <p className="text-caption text-ink-500">{x.note}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  )
}

/* ---------------------------------------------------------------- declines, attempts, code */

export function DeclineHistory({ declines }: { declines: OrderDecline[] }) {
  if (!declines.length) return null
  return (
    <ul className="divide-y divide-ink-50">
      {declines.map((d, i) => (
        <li key={i} className="py-2 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="text-body-sm font-medium text-ink-800">{d.pharmacy?.name ?? 'A partner pharmacy'}</span>
            <span className="tnum text-caption text-ink-400">{dateTime(d.at)}</span>
          </div>
          <p className="text-body-sm text-ink-600">
            {declineLabel(d.reasonCode)}
            {d.note ? <span className="text-ink-500"> · “{d.note}”</span> : null}
          </p>
          {d.by ? <p className="text-caption text-ink-400">Handed back by {d.by}</p> : null}
        </li>
      ))}
    </ul>
  )
}

const OUTCOME: Record<DeliveryAttempt['outcome'], { label: string; tone: Tone }> = { out: { label: 'Out now', tone: 'info' }, delivered: { label: 'Delivered', tone: 'success' }, failed: { label: 'Failed', tone: 'danger' } }

export function DeliveryAttempts({ attempts }: { attempts: DeliveryAttempt[] }) {
  if (!attempts.length) return <p className="text-body-sm text-ink-500">Not sent out yet.</p>
  return (
    <ul className="divide-y divide-ink-50">
      {attempts.map((a) => (
        <li key={a.attempt} className="py-2 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-body-sm font-medium text-ink-800">
              Attempt {a.attempt}
              <span className="font-normal text-ink-500"> · {a.rider.kind === 'fleet' ? 'KDC+ agent ' : ''}{a.rider.name ?? 'Rider'}{a.rider.mobile ? `, +91 ${a.rider.mobile}` : ''}</span>
              {a.rider.kind === 'fleet' ? <FleetChip code={a.rider.agentCode} className="ml-1.5 align-middle" /> : null}
            </span>
            <StatusBadge label={OUTCOME[a.outcome]?.label ?? a.outcome} tone={OUTCOME[a.outcome]?.tone ?? 'neutral'} />
          </div>
          <p className="tnum text-caption text-ink-400">
            Out {dateTime(a.outAt)}
            {a.pickedUpAt ? ` · picked up ${time(a.pickedUpAt)}` : ''}
            {a.endedAt ? ` · ended ${dateTime(a.endedAt)}` : ''}
          </p>
          {a.outcome === 'failed' ? <p className="text-body-sm text-critical-700">{failureLabel(a.failureReason)}{a.note ? <span className="text-ink-500"> · “{a.note}”</span> : null}</p> : null}
        </li>
      ))}
    </ul>
  )
}

/** The delivery code's state while out for delivery (staff never see the code itself). */
export function CodeState({ ops, status, admin }: { ops: OrderOps; status: string; admin?: boolean }) {
  if (status !== 'out_for_delivery') return null
  const { codeLocked, codeAttempts } = ops.delivery
  if (codeLocked) {
    return (
      <p role="status" className="flex items-start gap-2 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">
        <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>The delivery code is locked after {MAX_CODE_ATTEMPTS} wrong tries. {admin ? 'Reset it to send the patient a new code.' : 'Ask KDC+ to reset it; the patient then gets a new code.'}</span>
      </p>
    )
  }
  if (!codeAttempts) return null
  return (
    <p role="status" className="rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700">
      {codeAttempts} wrong delivery code{codeAttempts === 1 ? '' : 's'} so far · {MAX_CODE_ATTEMPTS - codeAttempts} tr{MAX_CODE_ATTEMPTS - codeAttempts === 1 ? 'y' : 'ies'} left before it locks.
    </p>
  )
}

/** The photo proof of delivery, fetched with the viewer's own route. */
export function ProofPhoto({ load, label = 'Proof of delivery' }: { load: () => Promise<{ blob: Blob }>; label?: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    let made: string | null = null
    load().then(
      ({ blob }) => {
        if (!alive) return
        made = URL.createObjectURL(blob)
        setUrl(made)
      },
      (e) => alive && setError(errorText(e)),
    )
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [load])
  if (error) {
    return (
      <p className="flex items-center gap-2 text-body-sm text-ink-500">
        <ImageOff className="size-4" aria-hidden />
        Couldn’t load the photo: {error}
      </p>
    )
  }
  if (!url) return <Skeleton className="h-48 w-full" />
  return (
    <a href={url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-tile ring-1 ring-ink-100">
      {/* A blob: URL from the backend; next/image can't optimise it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={label} className="mx-auto max-h-72 w-auto" />
    </a>
  )
}

/** Prescription record lines: verifier and prescriber. */
export function rxRecordItems(ops: OrderOps): [string, React.ReactNode][] {
  const r = ops.rxRecord
  return [
    ['Verified by', r.verifierName ? `${r.verifierName}${r.verifierRegNo ? ` · Reg. ${r.verifierRegNo}` : ''}` : '—'],
    ['Verified at', r.verifiedAt ? dateTime(r.verifiedAt) : '—'],
    ['Prescriber', r.prescriberName ? `${r.prescriberName}${r.prescriberRegNo ? ` · Reg. ${r.prescriberRegNo}` : ''}` : '—'],
    ['Prescription date', r.rxDate ? date(`${r.rxDate}T00:00:00+05:30`) : '—'],
  ]
}
