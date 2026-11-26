'use client'
/**
 * The pharmacy's proposed change on an order (docs/pharmacy-wave5-api.md §2): a substitute with the same
 * composition, fewer packs, or a medicine removed, waiting for the patient's consent until it expires. The order
 * view doesn't embed it, so this asks GET …/orders/:code/changes and keeps asking while the order can change.
 */
import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, CheckCircle2, Clock, Loader2, Minus, Replace, Trash2, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { dateTime, time } from '@/lib/format'
import { acceptChange, CHANGEABLE_STATUSES, listOrderChanges, openChange, paiseToRupees, rejectChange, timeLeft, type ChangeLine, type OrderChange } from '@/services/portal/patient-pharmacy'
import { ConfirmDialog } from '../common'
import { rupees } from '../ui/premium'
import { useVisibleInterval } from './parts'

const RELOAD_MS = 20_000
const money = (p: number) => rupees(paiseToRupees(Math.abs(p)))
const signed = (p: number) => (p === 0 ? 'No change' : `${p < 0 ? '−' : '+'}${money(p)}`)

const ACTION: Record<ChangeLine['action'], { label: string; icon: typeof Replace }> = {
  substitute: { label: 'Substitute', icon: Replace },
  reduce: { label: 'Fewer packs', icon: Minus },
  remove: { label: 'Removed', icon: Trash2 },
}

/** Each changed line: from → to, and what it does to the price. */
function ChangeLines({ lines }: { lines: ChangeLine[] }) {
  return (
    <ul className="divide-y divide-caution-100">
      {lines.map((l) => {
        const a = ACTION[l.action]
        return (
          <li key={l.orderItemId} className="flex flex-wrap items-start gap-3 py-3 first:pt-0 last:pb-0">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white text-caution-700 ring-1 ring-inset ring-caution-100">
              <a.icon className="size-4" />
            </span>
            <div className="min-w-0 flex-1 text-body-sm">
              <p className="text-caption font-bold tracking-[0.06em] text-caution-700 uppercase">{a.label}</p>
              {l.action === 'remove' || !l.to ? (
                <p className="text-ink-800">
                  <span className="line-through decoration-ink-300">
                    {l.from.name} × {l.from.qty}
                  </span>{' '}
                  won’t be sent
                </p>
              ) : l.action === 'reduce' ? (
                <p className="text-ink-800">
                  {l.from.name}: {l.from.qty} → <span className="font-semibold">{l.to.qty}</span> {l.to.qty === 1 ? 'pack' : 'packs'}
                </p>
              ) : (
                <p className="flex flex-wrap items-center gap-x-1.5 text-ink-800">
                  <span className="text-ink-500">
                    {l.from.name} × {l.from.qty}
                  </span>
                  <ArrowRight className="size-3.5 text-ink-400" aria-label="replaced by" />
                  <span className="font-semibold">
                    {l.to.name} × {l.to.qty}
                  </span>
                  <span className="w-full text-caption text-ink-500">Same composition · {money(l.to.unitPaise)} each (was {money(l.from.unitPaise)})</span>
                </p>
              )}
            </div>
            <span className={`tnum shrink-0 text-body-sm font-bold ${l.differencePaise > 0 ? 'text-critical-700' : l.differencePaise < 0 ? 'text-vital-700' : 'text-ink-500'}`}>{signed(l.differencePaise)}</span>
          </li>
        )
      })}
    </ul>
  )
}

/** The open proposal: what changes, the new total and refund, the time left, Accept / Reject. */
function ProposalBanner({ c, cod, onDone }: { c: OrderChange; cod: boolean; onDone: () => void }) {
  const [now, setNow] = useState(() => Date.now())
  const [accepting, setAccepting] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [note, setNote] = useState('')
  const [cancelOrder, setCancelOrder] = useState(false)
  const [busy, setBusy] = useState(false)
  const left = timeLeft(c.expiresAt, now)
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])
  const dearer = c.differencePaise > 0

  const accept = async () => {
    try {
      const r = await acceptChange(c.orderCode ?? '', c.code)
      setAccepting(false)
      toast.success('Change accepted', { description: r.refundPaise ? `Your order is updated. ${money(r.refundPaise)} is being refunded.` : 'Your order is updated.' })
      onDone()
    } catch (e) {
      toast.error(errorText(e))
      setAccepting(false)
      onDone()
    }
  }
  const reject = async () => {
    if (busy) return
    setBusy(true)
    try {
      const n = note.trim()
      await rejectChange(c.orderCode ?? '', c.code, { ...(n.length >= 2 ? { note: n } : {}), ...(cancelOrder ? { cancelOrder: true } : {}) })
      setRejecting(false)
      toast.success(cancelOrder ? 'Change rejected and order cancelled' : 'Change rejected', { description: cancelOrder ? (cod ? 'Nothing was charged.' : 'Any online payment is refunded in full.') : 'The pharmacy will send the order as placed, or hand it to another pharmacy.' })
      onDone()
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Proposed change" className="overflow-hidden rounded-card bg-caution-50 shadow-card ring-1 ring-inset ring-caution-200" data-testid="change-banner">
      <div className="flex flex-wrap items-start gap-3 p-5 sm:p-6">
        <Replace className="mt-0.5 size-5 shrink-0 text-caution-700" />
        <div className="min-w-0 flex-1">
          <p className="font-display text-body-lg font-bold text-ink-900">The pharmacy needs your OK to change this order</p>
          <p className="mt-0.5 text-body-sm text-ink-600">{c.note ? `“${c.note}”` : 'Some medicines can’t be sent exactly as ordered.'}</p>
        </div>
        <span className={`tnum inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-caption font-bold ${left ? 'bg-white text-caution-700 ring-1 ring-inset ring-caution-200' : 'bg-ink-100 text-ink-600'}`} aria-live="off">
          <Clock className="size-3.5" />
          {left ? `${left} left` : 'Expired'}
        </span>
      </div>
      <div className="px-5 pb-4 sm:px-6">
        <ChangeLines lines={c.lines} />
      </div>
      <dl className="tnum grid grid-cols-2 gap-x-4 gap-y-1 border-t border-caution-100 bg-white/60 px-5 py-3 text-body-sm sm:grid-cols-4 sm:px-6">
        <dt className="text-ink-500">Was</dt>
        <dd className="text-right text-ink-500 line-through sm:text-left">{money(c.oldTotalPaise)}</dd>
        <dt className="font-semibold text-ink-900">New total</dt>
        <dd className="text-right font-bold text-ink-900 sm:text-left">{money(c.newTotalPaise)}</dd>
        <dt className="text-ink-500">Difference</dt>
        <dd className={`text-right font-semibold sm:text-left ${dearer ? 'text-critical-700' : 'text-vital-700'}`}>{signed(c.differencePaise)}</dd>
        {c.refundPaise ? (
          <>
            <dt className="text-ink-500">Refund</dt>
            <dd className="text-right font-semibold text-vital-700 sm:text-left">{money(c.refundPaise)} to your payment method</dd>
          </>
        ) : null}
      </dl>
      {dearer && cod ? <p className="border-t border-caution-100 bg-white/60 px-5 pb-3 text-caption text-caution-700 sm:px-6">It costs more: you’d pay {money(c.newTotalPaise)} on delivery.</p> : null}
      <div className="flex flex-wrap items-center gap-2 border-t border-caution-100 bg-white px-5 py-3 sm:px-6">
        <p className="min-w-0 flex-1 text-caption text-ink-500">{left ? `Answer by ${time(c.expiresAt)}. If you don’t, the pharmacy sends the order as placed or hands it to another pharmacy.` : 'This proposal has expired.'}</p>
        <Button variant="secondary" onClick={() => setRejecting(true)} disabled={!left}>
          <XCircle />
          Reject
        </Button>
        <Button variant="success" className="shadow-cta" onClick={() => setAccepting(true)} disabled={!left}>
          <CheckCircle2 />
          Accept change
        </Button>
      </div>

      <ConfirmDialog
        open={accepting}
        onOpenChange={setAccepting}
        destructive={false}
        title="Accept the change?"
        body={
          <>
            Your order is updated as shown and the new total is <span className="font-semibold text-ink-900">{money(c.newTotalPaise)}</span>
            {c.refundPaise ? `; ${money(c.refundPaise)} is refunded to your original payment method (usually 5–7 working days)` : cod ? ', paid on delivery' : ''}.
          </>
        }
        confirmLabel="Accept change"
        onConfirm={accept}
      />
      <Dialog open={rejecting} onOpenChange={(o) => !busy && setRejecting(o)}>
        <DialogContent title="Reject the change?" description="Your order stays as you placed it.">
          <DialogBody className="space-y-4 text-body-sm text-ink-600">
            <p>The pharmacy will send it as placed if it can, or hand it to another KDC+ pharmacy. That may take a little longer.</p>
            <div>
              <label htmlFor="change-reject-note" className="mb-1.5 block font-medium text-ink-700">
                Reason (optional)
              </label>
              <Textarea id="change-reject-note" rows={2} maxLength={255} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. I’d rather wait for the original brand" />
            </div>
            <label className="flex cursor-pointer items-start gap-3 rounded-tile bg-ink-50/60 p-3">
              <Checkbox checked={cancelOrder} onCheckedChange={(v) => setCancelOrder(v === true)} aria-label="Cancel the whole order instead" className="mt-0.5" />
              <span>
                <span className="block font-semibold text-ink-900">Cancel the whole order instead</span>
                <span className="block text-caption text-ink-500">{cod ? 'Nothing is charged.' : 'Your online payment is refunded in full.'}</span>
              </span>
            </label>
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setRejecting(false)} disabled={busy}>
              Keep deciding
            </Button>
            <Button variant="destructive" onClick={() => void reject()} disabled={busy} aria-busy={busy}>
              {busy ? <Loader2 className="animate-spin" /> : null}
              {cancelOrder ? 'Reject and cancel order' : 'Reject change'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}

const RESULT: Record<Exclude<OrderChange['status'], 'proposed'>, string> = {
  accepted: 'You accepted the pharmacy’s change',
  rejected: 'You rejected the pharmacy’s change',
  expired: 'The pharmacy’s proposed change expired',
  withdrawn: 'The pharmacy withdrew its proposed change',
}

/** After a decision: what happened, in one line. */
function ChangeResult({ c, active }: { c: OrderChange; active: boolean }) {
  if (c.status === 'proposed') return null
  const accepted = c.status === 'accepted'
  if (!accepted && !active) return null
  const detail = accepted
    ? `New total ${money(c.newTotalPaise)}${c.refundPaise ? ` · ${money(c.refundPaise)} refunded to your original payment method` : ''}.`
    : c.status === 'rejected'
      ? 'Your order stays as you placed it. The pharmacy sends it as placed or hands it to another pharmacy.'
      : 'Your order stays as you placed it.'
  return (
    <div className={`flex items-start gap-3 rounded-card p-4 ring-1 ring-inset ${accepted ? 'bg-vital-50 ring-vital-100' : 'bg-white ring-ink-100'}`} role="status" data-testid="change-result">
      {accepted ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-vital-700" /> : <XCircle className="mt-0.5 size-5 shrink-0 text-ink-400" />}
      <div className="min-w-0 flex-1 text-body-sm">
        <p className={`font-semibold ${accepted ? 'text-vital-700' : 'text-ink-900'}`}>
          {RESULT[c.status]}
          {c.decidedAt ? <span className="font-normal text-ink-500"> · {dateTime(c.decidedAt)}</span> : null}
        </p>
        <p className="text-ink-600">{detail}</p>
      </div>
    </div>
  )
}

/**
 * The proposal on this order, if any. `onChanged`: the order was updated (accepted, or cancelled on reject),
 * so the page reloads it.
 */
export function OrderChangePanel({ order, onChanged }: { order: { code: string; status: string; paymentMethod: string }; onChanged: () => void }) {
  const changeable = CHANGEABLE_STATUSES.includes(order.status)
  const active = !['delivered', 'cancelled', 'returned'].includes(order.status)
  const fetcher = useCallback(() => listOrderChanges(order.code), [order.code])
  const res = useResource(fetcher, order.code, { keepOnError: true })
  useVisibleInterval(res.reload, RELOAD_MS, changeable)
  const changes = res.data ?? []
  const open = openChange(changes)
  const latest = changes[0] ?? null
  // Accepted, rejected, or refused (expired / the order moved on): both the proposal and the order may have changed.
  const done = () => {
    res.reload()
    onChanged()
  }
  if (open) return <ProposalBanner key={open.code} c={open} cod={order.paymentMethod === 'cod'} onDone={done} />
  return latest ? <ChangeResult c={latest} active={active} /> : null
}
