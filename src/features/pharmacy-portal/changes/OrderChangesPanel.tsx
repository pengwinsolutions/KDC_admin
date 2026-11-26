'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, CheckCircle2, Clock, Hourglass, Replace, Undo2, XCircle } from 'lucide-react'
import { Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { dateTime } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import type { PortalOrder } from '@/services/portal/pharmacy'
import { listOrderChanges, paise, withdrawOrderChange, type OrderChange, type OrderChangeLine } from '@/services/portal/returns'
import { confirmAction } from '@/store/overlay.store'
import { useCan } from '../wave5-ui'
import { ProposeChangeDialog } from './ProposeChangeDialog'

const POLL_MS = 20_000

/** "1 h 42 min" / "4 min 10 s" until `iso`; null once it has passed. */
function useCountdown(iso: string | null) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!iso) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [iso])
  if (!iso) return null
  const left = new Date(iso).getTime() - now
  if (left <= 0) return null
  const m = Math.floor(left / 60_000)
  const s = Math.floor((left % 60_000) / 1000)
  return { text: m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m >= 1 ? `${m} min ${String(s).padStart(2, '0')} s` : `${s} s`, urgent: left < 10 * 60_000 }
}

const ACTION_LABEL = { substitute: 'Substitute', reduce: 'Reduce', remove: 'Remove' } as const

/** One proposed line: from → to, with its price difference. */
export function ChangeLineRow({ l }: { l: OrderChangeLine }) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2">
      <span className="min-w-0 text-body-sm">
        <span className="mr-2 rounded-full bg-ink-50 px-1.5 py-0.5 text-micro font-semibold tracking-wide text-ink-500 uppercase">{ACTION_LABEL[l.action]}</span>
        <span className="text-ink-500 line-through decoration-ink-300">{l.from.qty} × {l.from.name}</span>
        {l.to ? (
          <>
            <ArrowRight className="mx-1.5 inline size-3.5 text-ink-300" aria-label="to" />
            <span className="font-medium text-ink-800">{l.to.qty} × {l.to.name}</span>
          </>
        ) : null}
      </span>
      <span className={cn('tnum shrink-0 text-caption font-medium', l.differencePaise > 0 ? 'text-caution-700' : l.differencePaise < 0 ? 'text-vital-700' : 'text-ink-500')}>
        {l.differencePaise > 0 ? '+' : ''}{paise(l.differencePaise)}
      </span>
    </li>
  )
}

function Totals({ c }: { c: OrderChange }) {
  return (
    <dl className="tnum mt-2 flex flex-wrap gap-x-6 gap-y-1 border-t border-ink-50 pt-2 text-caption">
      <div className="flex gap-1.5"><dt className="text-ink-400">Was</dt><dd className="text-ink-700">{paise(c.oldTotalPaise)}</dd></div>
      <div className="flex gap-1.5"><dt className="text-ink-400">New total</dt><dd className="font-semibold text-ink-900">{paise(c.newTotalPaise)}</dd></div>
      <div className="flex gap-1.5"><dt className="text-ink-400">Difference</dt><dd className={c.differencePaise > 0 ? 'text-caution-700' : 'text-vital-700'}>{c.differencePaise > 0 ? '+' : ''}{paise(c.differencePaise)}</dd></div>
      {c.refundPaise ? <div className="flex gap-1.5"><dt className="text-ink-400">Refund on accept</dt><dd className="text-ink-700">{paise(c.refundPaise)}</dd></div> : null}
    </dl>
  )
}

const RESULT = {
  accepted: { icon: CheckCircle2, tone: 'bg-vital-50 text-vital-800 ring-vital-100', title: 'The patient accepted the change', body: (c: OrderChange) => `The order was updated and the stock re-reserved${c.refundPaise ? `; ${paise(c.refundPaise)} is being refunded online` : ''}. Pack it as it is now.` },
  rejected: { icon: XCircle, tone: 'bg-critical-50 text-critical-800 ring-critical-100', title: 'The patient rejected the change', body: () => 'Send the order as placed if you can, or hand it back so another pharmacy can fill it. If the patient also cancelled, the order shows as cancelled.' },
  expired: { icon: Hourglass, tone: 'bg-caution-50 text-caution-800 ring-caution-100', title: 'No answer in time', body: () => 'The proposal expired. Send the order as placed if you can, propose another change, or hand it back.' },
  withdrawn: { icon: Undo2, tone: 'bg-ink-50 text-ink-700 ring-ink-100', title: 'Proposal withdrawn', body: () => 'The order is as placed. Pack it, or propose another change.' },
} as const

/**
 * Wave 5 on the order page (Partner portal): substitution / partial fulfilment with the
 * patient's consent. Before packing (placed, confirmed) a person with orders.approve can
 * propose a change; while it waits the order can't be packed. The latest outcome stays
 * visible with what to do next. The panel refreshes itself while a proposal is open and
 * reloads the order when it is decided.
 */
export function OrderChangesPanel({ order, onOrderChanged }: { order: PortalOrder; onOrderChanged: () => void }) {
  const { can } = useCan()
  const [tick, setTick] = useState(0)
  const fetchChanges = useCallback(() => listOrderChanges(order.id), [order.id])
  const res = useResource(fetchChanges, `${order.id}#${tick}`, { keepOnError: true })
  const [dialog, setDialog] = useState(false)
  const changes = res.data ?? []
  const open = changes.find((c) => c.status === 'proposed') ?? null
  const latest = changes[0] ?? null
  const countdown = useCountdown(open?.expiresAt ?? null)
  const beforePacking = order.status === 'placed' || order.status === 'confirmed'
  const canPropose = can('orders.approve') && beforePacking && !open

  // Poll while a proposal waits; when it is decided (or expires), the order may have changed.
  const wasOpen = useRef<string | null>(null)
  useEffect(() => {
    if (wasOpen.current && !open) onOrderChanged()
    wasOpen.current = open?.code ?? null
  }, [open, onOrderChanged])
  useEffect(() => {
    if (!open) return
    const t = setInterval(() => setTick((x) => x + 1), POLL_MS)
    return () => clearInterval(t)
  }, [open])
  // Past the deadline: ask again (the server's sweep closes it within a minute).
  useEffect(() => {
    if (open && !countdown) {
      const t = setTimeout(() => setTick((x) => x + 1), 5000)
      return () => clearTimeout(t)
    }
  }, [open, countdown])

  if (!beforePacking && !changes.length) return null
  if (!canPropose && !changes.length && !res.loading) return null

  const withdraw = (c: OrderChange) =>
    confirmAction({
      title: `Withdraw ${c.code}?`,
      description: 'The patient is told the proposal is withdrawn. The order stays as placed.',
      confirmLabel: 'Withdraw proposal',
      destructive: true,
      onConfirm: async () => {
        await act(() => withdrawOrderChange(order.id, c.code), 'Proposal withdrawn')
        setTick((x) => x + 1)
      },
    })

  const result = latest && latest.status !== 'proposed' ? RESULT[latest.status] : null
  return (
    <Panel
      title="Changes with the patient’s consent"
      description={open ? undefined : beforePacking ? 'Out of a medicine or short on packs? Propose a substitute (same salts), fewer packs or removing a line.' : undefined}
      actions={canPropose ? <Button size="sm" variant="secondary" onClick={() => setDialog(true)}><Replace />Propose change</Button> : undefined}
    >
      {open ? (
        <div className="rounded-tile bg-caution-50/70 p-3 ring-1 ring-caution-100" role="status">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Clock className="mt-0.5 size-4 shrink-0 text-caution-600" aria-hidden />
              <div>
                <p className="text-body-sm font-medium text-ink-900">Waiting for the patient · {open.code}</p>
                <p className="text-caption text-ink-500">
                  {countdown ? <>Expires in <span className={cn('tnum font-semibold', countdown.urgent ? 'text-critical-700' : 'text-caution-700')}>{countdown.text}</span> ({dateTime(open.expiresAt)}). </> : 'Expired; closing… '}
                  The order can’t be packed until they answer.
                </p>
              </div>
            </div>
            {can('orders.approve') ? <Button size="sm" variant="destructive-soft" onClick={() => withdraw(open)}><Undo2 />Withdraw</Button> : null}
          </div>
          <ul className="mt-2 divide-y divide-caution-100/70">{open.lines.map((l) => <ChangeLineRow key={l.orderItemId} l={l} />)}</ul>
          <Totals c={open} />
          {open.note ? <p className="mt-2 text-caption text-ink-500">Your note: “{open.note}”</p> : null}
        </div>
      ) : result && latest ? (
        <div className={cn('flex items-start gap-2.5 rounded-tile p-3 ring-1', result.tone)} role="status">
          <result.icon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div className="min-w-0">
            <p className="text-body-sm font-medium">{result.title} <span className="tnum font-normal opacity-70">· {latest.code}{latest.decidedAt ? `, ${dateTime(latest.decidedAt)}` : ''}</span></p>
            <p className="text-caption opacity-90">{result.body(latest)}</p>
            {latest.decisionNote ? <p className="mt-1 text-caption opacity-90">Patient’s note: “{latest.decisionNote}”</p> : null}
            <ul className="mt-1 divide-y divide-black/5">{latest.lines.map((l) => <ChangeLineRow key={l.orderItemId} l={l} />)}</ul>
          </div>
        </div>
      ) : res.loading && !res.data ? (
        <div className="h-10 animate-pulse rounded-tile bg-ink-50" />
      ) : null}
      {changes.length > 1 ? (
        <details className="mt-3 text-caption text-ink-500">
          <summary className="cursor-pointer select-none font-medium text-ink-600">Earlier proposals ({changes.length - 1})</summary>
          <ul className="mt-2 space-y-1">
            {changes.slice(1).map((c) => (
              <li key={c.code} className="tnum flex justify-between gap-3">
                <span>{c.code} · {c.lines.length} line{c.lines.length === 1 ? '' : 's'}</span>
                <span>{c.status} · {dateTime(c.decidedAt ?? c.createdAt)}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {res.refreshError ? <p className="mt-2 text-caption text-ink-400">Couldn’t refresh: {res.refreshError}</p> : null}
      {dialog ? (
        <ProposeChangeDialog
          order={order}
          open
          onOpenChange={setDialog}
          done={() => {
            setDialog(false)
            setTick((x) => x + 1)
          }}
        />
      ) : null}
    </Panel>
  )
}
