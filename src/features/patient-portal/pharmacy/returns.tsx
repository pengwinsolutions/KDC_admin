'use client'
/**
 * Post-delivery returns on My KDC+ (docs/pharmacy-wave5-api.md §1): the return cards on a delivered order
 * (requested → approved / not accepted → received → refunded, withdraw while requested), the
 * "Return or report a problem" entry, and the "My returns" list on the orders page.
 */
import Link from 'next/link'
import { useCallback, useState } from 'react'
import { ChevronRight, Loader2, PackageOpen, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { date, dateTime } from '@/lib/format'
import {
  cancelReturn,
  canRequestReturn,
  listMyReturns,
  listOrderReturns,
  notReceivedWhy,
  paiseToRupees,
  RETURN_STATUS_LABEL,
  returnableQty,
  returnDeadline,
  type PlacedOrder,
  type ReturnView,
} from '@/services/portal/patient-pharmacy'
import { ConfirmDialog } from '../common'
import { Badge, Section, StatusTimeline, rupees, type TimelineStep, type Tone } from '../ui/premium'

const TONE: Record<ReturnView['status'], Tone> = { requested: 'brand', approved: 'brand', rejected: 'critical', received: 'brand', refunded: 'vital', cancelled: 'ink' }

export function ReturnBadge({ r }: { r: Pick<ReturnView, 'status' | 'decision'> }) {
  const { status } = r
  return (
    <Badge tone={TONE[status]} dot={status === 'requested' || status === 'approved' || status === 'received'}>
      {notReceivedWhy(r) !== null ? 'Closed: not received' : RETURN_STATUS_LABEL[status]}
    </Badge>
  )
}

export const returnHref = (orderCode: string) => `/my/orders/${encodeURIComponent(orderCode)}/return`
const packs = (n: number) => `${n} ${n === 1 ? 'pack' : 'packs'}`
const refundWhere = (r: ReturnView) => (r.paymentMethod === 'online' ? 'to your original payment method; it usually arrives in 5–7 working days' : 'in cash by the pharmacy')

/** Where the return stands, as the patient's steps. */
function returnSteps(r: ReturnView): TimelineStep[] {
  const credit = r.creditNote ? paiseToRupees(r.creditNote.totalPaise) : null
  const steps: TimelineStep[] = [{ label: 'Return requested', detail: `${r.reasonLabel}${r.source === 'admin' ? ' · opened by KDC+ support' : ''}`, at: dateTime(r.createdAt), state: 'done' }]
  if (r.status === 'rejected')
    return [...steps, { label: 'Not accepted', detail: r.decision?.note ? `The pharmacy said: “${r.decision.note}”` : 'The pharmacy didn’t accept this return.', at: r.decision?.at ? dateTime(r.decision.at) : undefined, state: 'failed' }]
  const decided = r.status !== 'requested'
  const received = r.status === 'received' || r.status === 'refunded'
  const refunded = r.status === 'refunded'
  return [
    ...steps,
    {
      label: decided ? 'Approved' : 'Pharmacy reviewing',
      detail: decided ? [r.decision?.note ? `“${r.decision.note}”` : null, received ? null : 'Keep the packs ready; the pharmacy arranges to collect them.'].filter(Boolean).join(' · ') || undefined : `${r.pharmacy.name} reviews your request, usually within a day.`,
      at: decided && r.decision?.at ? dateTime(r.decision.at) : undefined,
      state: decided ? 'done' : 'current',
    },
    {
      label: 'Received by the pharmacy',
      detail: received ? (credit !== null ? `Credit note ${r.creditNote!.number} for ${rupees(credit)}` : 'Checked by the pharmacy') : undefined,
      at: received && r.receivedAt ? dateTime(r.receivedAt) : undefined,
      state: received ? 'done' : decided ? 'current' : 'todo',
    },
    {
      label: 'Refunded',
      detail: refunded && r.refund ? `${rupees(paiseToRupees(r.refund.amountPaise))} ${r.refund.method === 'cash' ? 'returned in cash' : 'refunded to your original payment method; it usually arrives in 5–7 working days'}` : received && credit !== null ? `${rupees(credit)} will be refunded ${refundWhere(r)}.` : undefined,
      at: refunded && r.refund?.at ? dateTime(r.refund.at) : undefined,
      state: refunded ? 'done' : received ? 'current' : 'todo',
    },
  ]
}

/** One return on the order page: what was returned, where it stands, and withdraw while it's only requested. */
export function ReturnCard({ r, onChanged }: { r: ReturnView; onChanged: () => void }) {
  const [asking, setAsking] = useState(false)
  const withdraw = async () => {
    try {
      await cancelReturn(r.code)
      toast.success('Return withdrawn')
      setAsking(false)
      onChanged()
    } catch (e) {
      toast.error(errorText(e))
    }
  }
  const items = r.lines.reduce((t, l) => t + l.qty, 0)
  const missing = notReceivedWhy(r)
  return (
    <article className="rounded-card bg-white p-5 shadow-tile sm:p-6" aria-label={`Return ${r.code}`} data-testid="return-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-display text-body-lg font-bold text-ink-900">Return · {packs(items)}</p>
          <p className="tnum text-caption text-ink-400">
            {r.code} · {date(r.createdAt)}
          </p>
        </div>
        <ReturnBadge r={r} />
      </div>
      <ul className="mt-3 space-y-1 text-body-sm text-ink-700">
        {r.lines.map((l) => (
          <li key={l.id} className="flex justify-between gap-3">
            <span className="min-w-0 truncate">{l.name}</span>
            <span className="tnum shrink-0 text-ink-500">
              {l.receivedQty != null && l.receivedQty !== l.qty ? `${l.receivedQty} of ${l.qty} accepted` : `× ${l.qty}`}
            </span>
          </li>
        ))}
      </ul>
      {r.note ? <p className="mt-2 text-caption text-ink-500">Your note: “{r.note}”</p> : null}
      {missing !== null ? (
        <p className="mt-3 text-body-sm text-ink-600">The medicines didn’t reach the pharmacy{missing ? ` (${missing})` : ''}. Nothing was refunded.</p>
      ) : r.status === 'cancelled' ? (
        <p className="mt-3 text-body-sm text-ink-500">You withdrew this return{r.decision?.at ? ` on ${date(r.decision.at)}` : ''}.</p>
      ) : (
        <div className="mt-4">
          <StatusTimeline steps={returnSteps(r)} />
        </div>
      )}
      {r.status === 'requested' ? (
        <div className="mt-4 border-t border-ink-50 pt-3">
          <Button variant="ghost" size="sm" className="text-critical-700" onClick={() => setAsking(true)}>
            <Undo2 />
            Withdraw return
          </Button>
        </div>
      ) : null}
      <ConfirmDialog open={asking} onOpenChange={setAsking} title="Withdraw this return?" body="The pharmacy won’t act on it. You can ask again while the order is still within its return window." confirmLabel="Withdraw" cancelLabel="Keep it" onConfirm={withdraw} />
    </article>
  )
}

/**
 * A delivered order's returns, and the button to start one while the return window is open and something is
 * still returnable. `returns` comes from the order page so it can refresh it with the order; `days` is the return window.
 */
export function OrderReturns({ order, returns, days, onChanged }: { order: PlacedOrder; returns: ReturnView[] | null; days?: number; onChanged: () => void }) {
  const left = returns ? returnableQty(order.lines, returns).reduce((a, b) => a + b, 0) : 0
  const open = canRequestReturn(order, days)
  const end = returnDeadline(order, days)
  if (order.status !== 'delivered') return null
  return (
    <Section
      title="Returns"
      description={open ? `Damaged, expired or wrong medicines can be returned until ${end ? date(end.toISOString()) : 'the return window closes'}.` : 'The return window for this order has closed. For help, contact support.'}
      action={
        open && returns && left > 0 ? (
          <Button asChild size="sm" className="shadow-cta">
            <Link href={returnHref(order.code)}>
              <PackageOpen />
              Return or report a problem
            </Link>
          </Button>
        ) : null
      }
    >
      {!returns ? (
        <p className="flex items-center gap-2 text-body-sm text-ink-500">
          <Loader2 className="size-4 animate-spin" /> Loading returns…
        </p>
      ) : !returns.length ? (
        <p className="text-body-sm text-ink-500">{open ? 'Something wrong with a medicine? Tell us and the pharmacy will sort it out.' : 'No returns on this order.'}</p>
      ) : (
        <div className="space-y-4">
          {returns.map((r) => (
            <ReturnCard key={r.code} r={r} onChanged={onChanged} />
          ))}
          {open && left === 0 ? <p className="text-caption text-ink-400">Every pack on this order is already in a return.</p> : null}
        </div>
      )}
    </Section>
  )
}

/** The order page's returns, loaded once the order is delivered. */
export function useOrderReturns(code: string, delivered: boolean) {
  const fetcher = useCallback(() => (delivered ? listOrderReturns(code) : Promise.resolve([] as ReturnView[])), [code, delivered])
  return useResource(fetcher, `${code}:${delivered}`, { keepOnError: true })
}

/** "My returns" on the orders page: every return, newest first; each opens its order. */
export function MyReturns() {
  const list = useResource(listMyReturns, '', { keepOnError: true })
  const rows = list.data ?? []
  if (!rows.length) return null
  return (
    <section aria-label="My returns" className="min-w-0">
      <h2 className="mb-3 text-caption font-bold tracking-[0.08em] text-ink-400 uppercase">My returns</h2>
      <ul className="divide-y divide-ink-50 overflow-hidden rounded-card bg-white shadow-tile">
        {rows.map((r) => {
          const items = r.lines.reduce((t, l) => t + l.qty, 0)
          const money = r.refund ? `${rupees(paiseToRupees(r.refund.amountPaise))} refunded` : r.creditNote ? `${rupees(paiseToRupees(r.creditNote.totalPaise))} to refund` : null
          return (
            <li key={r.code}>
              <Link href={`/my/orders/${encodeURIComponent(r.orderCode)}#returns`} className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-ink-50/60 focus-visible:outline-2 focus-visible:outline-brand-600">
                <span className="grid size-10 shrink-0 place-items-center rounded-tile bg-brand-50 text-brand-600">
                  <Undo2 className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body-sm font-semibold text-ink-900">
                    {r.reasonLabel} · {packs(items)}
                  </span>
                  <span className="tnum block truncate text-caption text-ink-400">
                    {r.code} · order {r.orderCode} · {date(r.createdAt)}
                    {money ? ` · ${money}` : ''}
                  </span>
                </span>
                <ReturnBadge r={r} />
                <ChevronRight className="size-4 shrink-0 text-ink-300" aria-hidden />
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
