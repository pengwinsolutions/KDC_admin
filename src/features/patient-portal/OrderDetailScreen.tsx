'use client'
/**
 * Tracking one medicine order (the app's OrderTrackingScreen): where it is on the five
 * steps, reloaded every 20 seconds while open; paying a held order; a late order; the
 * pharmacy's invoice once delivered. Patients can't cancel an order themselves (the app
 * can't either): support can, so the page says how to reach them. While it's out for delivery,
 * the delivery code to give the rider and the rider's number; a failed attempt and what happens
 * next; a return to the pharmacy and its refund; each attempt at delivery.
 */
import Link from 'next/link'
import { useCallback, useState } from 'react'
import { AlertTriangle, Check, Clock, Copy, CreditCard, Download, Headphones, KeyRound, Loader2, Lock, MapPin, Package, PackageOpen, PackageX, Phone, ShieldCheck, Store, Truck, Undo2, Wallet, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ApiError } from '@/lib/api/errors'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { dateTime, time } from '@/lib/format'
import { addressLine, invoicePdf, num, pharmacyName } from '@/services/portal/patient'
import { CANCEL_REASONS, canPatientCancel, cancelPharmacyOrder, canRequestReturn, deliveryWindow, returnableQty, getPlacedOrder, isDelayed, isPickup, lastFailure, MAX_DELIVERY_ATTEMPTS, orderedAt, orderInvoice, returnReason, type DeliveryAttempt, type PlacedOrder } from '@/services/portal/patient-pharmacy'
import { payFor } from './checkout'
import { ChoiceChips, download } from './common'
import { Badge, EmptyState, PageHeader, Section, StatusTimeline, SummaryCard, rupees, type TimelineStep } from './ui/premium'
import { payKeyFor } from './pharmacy/CheckoutScreen'
import { MedicineThumb, usePharmacyRules, useVisibleInterval } from './pharmacy/parts'
import { OrderChangePanel } from './pharmacy/OrderChange'
import { OrderReturns, returnHref, useOrderReturns } from './pharmacy/returns'
import { OrderAgainButton, orderBadge, RefreshNote } from './OrdersScreen'

/** The app's five tracking steps (domain/orderTracking.ts PHARMACY_STAGES) and the server status each one is. */
const STAGES = ['Order confirmed', 'Prescription verified', 'Packed at pharmacy', 'Out for delivery', 'Delivered'] as const
const PICKUP_STAGES = [...STAGES.slice(0, 3), 'Ready for pickup', 'Collected']
const STEP: Record<string, number> = { pending_payment: 0, placed: 0, confirmed: 1, packed: 2, out_for_delivery: 3, delivery_failed: 3, delivered: 4 }
const RELOAD_MS = 20_000

/** "This order was cancelled. Reason: Ordered by mistake." Older reasons repeat who cancelled it ("Cancelled by the patient: …"); that part is dropped. */
const cancelSentence = (raw: string | null | undefined) => {
  const uncollected = /^not collected(?:: *(.*))?$/i.exec((raw ?? '').trim())
  if (uncollected) return `This order wasn’t collected${uncollected[1] ? ` (${uncollected[1]})` : ''}, so it was cancelled.`
  const reason = (raw ?? '').trim().replace(/^cancel+ed by (?:the )?(?:patient|you|customer)\s*[:.\-–—]?\s*/i, '').trim()
  if (!reason || /^no reason given\.?$/i.test(reason)) return 'This order was cancelled.'
  return `This order was cancelled. Reason: ${reason}${/[.!?]$/.test(reason) ? '' : '.'}`
}

export function PatientOrderDetailScreen({ code }: { code: string }) {
  const fetchOne = useCallback(() => getPlacedOrder(code), [code])
  // A failed background reload (offline, a flaky connection) keeps the last good copy on screen.
  const res = useResource(fetchOne, code, { keepOnError: true })
  const rules = usePharmacyRules()
  const [paying, setPaying] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const o = res.data
  const returnsRes = useOrderReturns(code, o?.status === 'delivered')
  const live = o ? !['delivered', 'cancelled', 'returned'].includes(o.status) && !(o.status === 'pending_payment' && !o.paymentRequired) : true

  // The server's stage, reloaded while the order is on its way and the tab is showing.
  const { reload } = res
  const tick = useCallback(() => {
    reload()
    setNow(Date.now())
  }, [reload])
  useVisibleInterval(tick, RELOAD_MS, live)
  // A delivered order's returns move on (approved, received, refunded) while the page is open.
  const reloadReturns = returnsRes.reload
  useVisibleInterval(reloadReturns, RELOAD_MS * 3, o?.status === 'delivered')

  if (res.error && !o)
    return (
      <>
        <PageHeader title="Track order" subtitle={code} back={{ href: '/my/orders', label: 'Orders' }} />
        {res.errorStatus === 404 ? (
          <EmptyState
            icon={<PackageX />}
            title="We couldn’t find this order"
            body={`There’s no order ${code} on your account. Check the link, or find it in your medicine orders.`}
            action={
              <Button asChild size="lg" className="shadow-cta">
                <Link href="/my/orders">Orders</Link>
              </Button>
            }
          />
        ) : (
          <EmptyState icon={<AlertTriangle />} title="We couldn’t load this order" body={res.error} action={<Button variant="secondary" onClick={res.reload}>Try again</Button>} />
        )}
      </>
    )
  if (!o)
    return (
      <div aria-busy>
        <div className="mb-5 h-14 w-64 animate-pulse rounded bg-white" />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-5">
            <div className="h-36 animate-pulse rounded-card bg-white shadow-card" />
            <div className="h-80 animate-pulse rounded-card bg-white shadow-card" />
          </div>
          <div className="h-72 animate-pulse rounded-card bg-white shadow-card" />
        </div>
      </div>
    )

  const stopped = o.status === 'cancelled' || o.status === 'returned'
  const lapsed = o.status === 'pending_payment' && !o.paymentRequired
  /** Held for online payment: nothing is promised (no arrival, no pharmacy) until it's paid. */
  const unpaid = o.status === 'pending_payment' && o.paymentRequired
  const at = orderedAt(o)
  const stage = STEP[o.status] ?? 0
  const delivered = o.status === 'delivered'
  const delayed = isDelayed(o, new Date(now))
  const slotText = deliveryWindow(o.deliverySlot)
  const cod = o.paymentMethod === 'cod'
  const out = o.status === 'out_for_delivery'
  const pickup = isPickup(o)
  const stages: readonly string[] = pickup ? PICKUP_STAGES : STAGES
  const payLater = pickup ? 'Pay at the store' : 'Cash on delivery'
  /** The rider couldn't deliver; it goes out again or back to the pharmacy. */
  const failed = o.status === 'delivery_failed'
  const returned = o.status === 'returned'
  const attempts = o.deliveryAttempts ?? []
  const lastFail = lastFailure(o)
  const failReason = lastFail?.reason ?? 'the rider couldn’t complete it'
  const retryLeft = Math.max(0, MAX_DELIVERY_ATTEMPTS - attempts.length)

  // When each step was reached, from the status history.
  const reached: (string | undefined)[] = []
  for (const h of o.history ?? []) {
    const i = STEP[h.to]
    if (i !== undefined && h.to !== 'pending_payment' && !reached[i]) reached[i] = h.at
  }
  if (!unpaid) reached[0] ??= o.placedAt ?? undefined

  const paidNote = cod ? payLater : o.paymentRequired ? 'Waiting for payment' : 'Payment received'
  const rider = o.rider?.name ? o.rider : null
  const stageSteps: TimelineStep[] = stages.map((label, i) => {
    const state: TimelineStep['state'] = unpaid ? 'todo' : i < stage || (delivered && i === stage) ? 'done' : i === stage ? (failed ? 'failed' : 'current') : 'todo'
    if (failed && i === stage)
      return {
        label: 'Delivery attempt failed',
        detail: `We couldn’t deliver it: ${failReason}. ${retryLeft ? 'We’ll try again, or call you to arrange a better time.' : 'The pharmacy will call you about what happens next.'}`,
        at: lastFail?.endedAt ? dateTime(lastFail.endedAt) : undefined,
        state,
      }
    const detail = [
      `${paidNote} · ${o.code}`,
      o.rxRequired ? (o.rxVerified ? 'Checked by our registered pharmacist' : 'Our registered pharmacist is checking your prescription') : 'No prescription needed',
      pharmacyName(o.pharmacy),
      pickup ? (stage >= 3 ? 'Give your pickup code at the pharmacy counter' : 'We’ll send you a pickup code when it’s ready') : rider ? `${rider.name} is on the way with your order` : 'A delivery partner brings your order',
      delivered && o.deliveredAt ? `${pickup ? 'Collected' : 'Delivered'} ${dateTime(o.deliveredAt)}` : unpaid ? `Slot ${slotText}, once paid` : `${pickup ? 'Collect' : 'Expected'} ${slotText}`,
    ][i]
    return { label, detail: unpaid ? undefined : detail, at: state !== 'todo' && reached[i] ? dateTime(reached[i]) : undefined, state }
  })
  const steps: TimelineStep[] = unpaid
    ? [
        {
          label: 'Waiting for payment',
          detail: `Pay ${rupees(o.bill.total)}${o.holdExpiresAt ? ` by ${time(o.holdExpiresAt)}` : ''} to confirm the order · ${o.code}`,
          at: at ? dateTime(at) : undefined,
          state: 'current',
        },
        ...stageSteps,
      ]
    : stageSteps

  const payNow = async () => {
    if (paying) return
    setPaying(true)
    try {
      const r = await payFor(o.code, payKeyFor(o.code))
      if (r.status === 'paid') toast.success('Payment received', { description: 'Your order is confirmed.' })
      else if (r.status === 'pending') toast.message('Waiting for your bank to confirm the payment')
      else if (r.status === 'cancelled') toast.message('Payment cancelled. Nothing was charged.')
      else toast.error(r.reason)
      res.reload()
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setPaying(false)
    }
  }

  const getInvoice = async () => {
    try {
      const inv = await orderInvoice(o.code)
      if (!inv) return toast.message('The invoice isn’t ready yet. It’s issued by the pharmacy when you receive your order.')
      await download(() => invoicePdf(inv.number), `${inv.number.replace(/\//g, '-')}.pdf`)
    } catch (e) {
      toast.error(errorText(e))
    }
  }

  const support = rules?.supportPhone

  return (
    <>
      <PageHeader title="Track order" subtitle={`${o.code} · ${o.placedAt ? 'placed' : 'ordered'} ${dateTime(at)}`} back={{ href: '/my/orders', label: 'Orders' }} badge={orderBadge(o)} />
      <RefreshNote error={res.refreshError} loading={res.loading} onRetry={res.reload} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="min-w-0 space-y-5">
          {/* Hero: where it is now. */}
          <section className={`rounded-card p-5 text-white shadow-card sm:p-6 ${stopped || lapsed ? 'bg-ink-700' : failed ? 'bg-gradient-to-br from-[#5a3a00] to-caution-600' : delivered ? 'bg-gradient-to-br from-[#0b3b26] to-vital-600' : unpaid || delayed ? 'bg-gradient-to-br from-[#5a3a00] to-caution-600' : 'bg-gradient-to-br from-brand-900 to-brand-600'}`}>
            <div className="flex items-center gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-tile bg-white/15 ring-1 ring-inset ring-white/20">{returned ? <Undo2 className="size-6" /> : stopped || lapsed ? <XCircle className="size-6" /> : failed ? <AlertTriangle className="size-6" /> : unpaid ? <CreditCard className="size-6" /> : delayed ? <Clock className="size-6" /> : pickup ? <Store className="size-6" /> : <Truck className="size-6" />}</span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-title-sm font-bold">{stopped ? o.stage : lapsed ? 'Payment window closed' : failed ? 'Delivery attempt failed' : delivered ? stages[4] : unpaid ? 'Waiting for payment' : delayed ? 'Running late' : pickup ? (out ? 'Ready for pickup' : `Collect ${slotText}`) : `Arriving ${slotText}`}</p>
                <p className="mt-0.5 text-body-sm text-white/70">
                  {o.lines.length} {o.lines.length === 1 ? 'item' : 'items'} · {rupees(o.bill.total)}
                  {res.loading ? <Loader2 className="ml-2 inline size-3.5 animate-spin" aria-label="Updating" /> : null}
                </p>
              </div>
            </div>
            {!stopped && !lapsed ? (
              <>
                <div className="mt-5 flex gap-1.5" aria-hidden>
                  {stages.map((s, i) => (
                    <span key={s} className={`h-1.5 flex-1 rounded-full ${!unpaid && i <= stage ? 'bg-white/90' : 'bg-white/25'}`} />
                  ))}
                </div>
                <p className="mt-2 text-caption text-white/70">
                  {unpaid
                    ? 'Confirmed once paid · nothing is charged if the hold ends'
                    : failed
                      ? `Attempt ${attempts.length || 1} of ${MAX_DELIVERY_ATTEMPTS} didn’t go through · ${retryLeft ? 'we’ll try again' : 'the pharmacy will call you'}`
                      : delayed ? `Was due ${slotText} · Step ${stage + 1} of 5 · ${stages[stage]}` : `Step ${stage + 1} of 5 · ${stages[stage]}`}
                </p>
              </>
            ) : null}
          </section>

          {!unpaid && !lapsed ? <OrderChangePanel order={o} onChanged={res.reload} /> : null}

          {pickup && o.store && !stopped && !lapsed ? <PickupStore store={o.store} ready={out} /> : null}

          {out ? <OutForDelivery o={o} support={rules?.supportPhone ?? null} /> : null}

          {failed ? (
            <div className="flex flex-wrap items-start gap-4 rounded-card bg-caution-50 p-5 ring-1 ring-inset ring-caution-100" role="status">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-caution-700" />
              <div className="min-w-0 flex-1">
                <p className="text-body-sm font-bold text-caution-700">We couldn’t deliver your order</p>
                <p className="text-body-sm text-caution-700/90">
                  Reason: {failReason}.{' '}
                  {retryLeft
                    ? `We’ll try again: the pharmacy will send it out again or call you to arrange a better time. You’ll get a new delivery code when it’s on the way (${retryLeft} ${retryLeft === 1 ? 'attempt' : 'attempts'} left).`
                    : 'This was the last delivery attempt. The pharmacy will call you; if it can’t be delivered, it goes back to the pharmacy and any online payment is refunded.'}
                </p>
                {lastFail?.reason && /address/i.test(lastFail.reason) ? <p className="mt-1 text-body-sm text-caution-700/90">If the address needs correcting, contact support.</p> : null}
              </div>
              <Button asChild variant="secondary" size="sm">
                <Link href="/my/help">
                  <Headphones />
                  Support
                </Link>
              </Button>
            </div>
          ) : null}

          {o.paymentRequired ? (
            <div className="flex flex-wrap items-center gap-4 rounded-card bg-caution-50 p-5 ring-1 ring-inset ring-caution-100" role="status">
              <Clock className="size-5 shrink-0 text-caution-700" />
              <div className="min-w-0 flex-1">
                <p className="text-body-sm font-bold text-caution-700">Waiting for payment</p>
                <p className="text-body-sm text-caution-700/90">
                  Your medicines are held{o.holdExpiresAt ? ` until ${time(o.holdExpiresAt)}` : ' for a few minutes'}. Pay to confirm the order; otherwise it lapses and nothing is charged.
                </p>
              </div>
              {rules?.online ? (
                <Button className="shadow-cta" onClick={() => void payNow()} disabled={paying}>
                  {paying ? <Loader2 className="animate-spin" /> : <CreditCard />}
                  Pay {rupees(o.bill.total)}
                </Button>
              ) : (
                <p className="text-caption text-caution-700">Online payments aren’t available right now.</p>
              )}
            </div>
          ) : null}

          {lapsed ? (
            <div className="flex items-start gap-3 rounded-card bg-white p-5 shadow-tile">
              <XCircle className="mt-0.5 size-5 shrink-0 text-ink-400" />
              <p className="min-w-0 flex-1 text-body-sm text-ink-600">This order wasn’t paid in time, so it lapsed. Nothing was charged.</p>
              <OrderAgainButton lines={o.lines} label="Order again" />
            </div>
          ) : null}

          {delayed ? (
            <div className="flex flex-wrap items-start gap-4 rounded-card bg-caution-50 p-5 ring-1 ring-inset ring-caution-100" role="status">
              <Package className="mt-0.5 size-5 shrink-0 text-caution-700" />
              <div className="min-w-0 flex-1">
                <p className="text-body-sm font-bold text-caution-700">Your order is delayed</p>
                <p className="text-body-sm text-caution-700/90">It was due {slotText}. Your medicines are safe; we’re on it and you’ll be notified as it moves.</p>
              </div>
              <Button asChild variant="secondary" size="sm">
                <Link href="/my/help">
                  <Headphones />
                  Support
                </Link>
              </Button>
            </div>
          ) : null}

          {returned ? (
            <div className="flex flex-wrap items-start gap-3 rounded-card bg-white p-5 shadow-tile" role="status">
              <Undo2 className="mt-0.5 size-5 shrink-0 text-ink-400" />
              <div className="min-w-0 flex-1 text-body-sm text-ink-700">
                <p className="font-semibold text-ink-900">Your order went back to the pharmacy</p>
                <p className="mt-0.5">
                  We couldn’t deliver it{returnReason(o.cancellation?.reason) ? `: ${returnReason(o.cancellation?.reason)}` : ''}, so the order was cancelled.
                </p>
                <p className="mt-1">
                  {num(o.cancellation?.refundAmount) > 0
                    ? `${rupees(o.cancellation?.refundAmount)} is being refunded to ${o.paidVia ?? 'your original payment method'}; it usually arrives in 5–7 working days.`
                    : cod
                      ? 'It was cash on delivery, so nothing was charged.'
                      : 'Nothing was charged.'}
                </p>
              </div>
              <OrderAgainButton lines={o.lines} label="Order again" variant="primary" />
            </div>
          ) : stopped ? (
            <div className="flex flex-wrap items-start gap-3 rounded-card bg-white p-5 shadow-tile" role="status">
              <XCircle className="mt-0.5 size-5 shrink-0 text-ink-400" />
              <p className="min-w-0 flex-1 text-body-sm text-ink-700">
                {cancelSentence(o.cancellation?.reason)}
                {o.cancellation?.refundAmount != null && num(o.cancellation.refundAmount) > 0 ? ` ${rupees(o.cancellation.refundAmount)} is refunded to the original payment method.` : cod || o.paymentStatus !== 'paid' ? ' Nothing was charged.' : ''}
              </p>
              <OrderAgainButton lines={o.lines} label="Order again" />
            </div>
          ) : null}

          {!stopped && !lapsed ? (
            <Section title="Order progress">
              <StatusTimeline steps={steps} />
            </Section>
          ) : null}

          {attempts.length > 1 || attempts.some((a) => a.outcome === 'failed') ? <AttemptsHistory attempts={attempts} /> : null}

          <Section title="Items in this order" padded={false}>
            <ul className="divide-y divide-ink-50 px-5 sm:px-6">
              {o.lines.map((l) => (
                <li key={l.medicineCode + l.name} className="flex items-center gap-3 py-3">
                  <MedicineThumb m={{ name: l.name, photoUrl: null, rxRequired: Boolean(l.rxRequired) }} size="sm" />
                  <span className="min-w-0 flex-1">
                    <Link href={`/my/pharmacy/medicines/${encodeURIComponent(l.medicineCode)}`} className="block truncate text-body-sm font-semibold text-ink-900 hover:text-brand-700">
                      {l.name}
                    </Link>
                    <span className="block text-caption text-ink-400">
                      Qty {l.qty} · {rupees(l.unitPrice)} each
                    </span>
                  </span>
                  <span className="tnum text-body-sm font-bold text-ink-900">{rupees(num(l.unitPrice) * l.qty)}</span>
                </li>
              ))}
            </ul>
            {delivered ? (
              <div className="flex flex-wrap items-center justify-center gap-2 rounded-b-card border-t border-ink-100 px-5 py-3">
                <OrderAgainButton lines={o.lines} label="Reorder these medicines" size="md" />
                {canRequestReturn(o, rules?.returnWindowDays) && returnsRes.data && returnableQty(o.lines, returnsRes.data).some((n) => n > 0) ? (
                  <Button asChild variant="ghost" className="text-brand-700">
                    <Link href={returnHref(o.code)}>
                      <PackageOpen />
                      Return or report a problem
                    </Link>
                  </Button>
                ) : null}
                <Button variant="ghost" className="text-brand-700" onClick={() => void getInvoice()}>
                  <Download />
                  Download invoice
                </Button>
              </div>
            ) : null}
          </Section>

          {delivered ? (
            <div id="returns" className="scroll-mt-24">
              <OrderReturns order={o} returns={returnsRes.data} days={rules?.returnWindowDays} onChanged={returnsRes.reload} />
            </div>
          ) : null}
        </div>

        <aside className="space-y-5 lg:sticky lg:top-20">
          <SummaryCard
            title="Bill"
            rows={[
              { label: `Item total (${o.lines.length})`, value: rupees(o.bill.subtotal) },
              ...(num(o.bill.memberSaving) ? [{ label: 'KDC+ Plus saving', value: `−${rupees(o.bill.memberSaving)}`, tone: 'saving' as const }] : []),
              { label: pickup ? 'Store pickup' : 'Delivery fee', value: num(o.bill.deliveryFee) ? rupees(o.bill.deliveryFee) : 'FREE', tone: num(o.bill.deliveryFee) ? ('default' as const) : ('saving' as const) },
            ]}
            total={o.bill.total}
            totalLabel={cod && !delivered && !stopped ? (pickup ? 'Pay at the store' : 'Pay on delivery') : 'Total'}
          />
          <Section title={pickup ? 'Pickup details' : 'Delivery details'}>
            <ul className="space-y-3 text-body-sm text-ink-600">
              <li className="flex gap-3">
                <MapPin className="mt-0.5 size-4 shrink-0 text-ink-400" />
                <span>{pickup ? (o.store ? `Collect from ${o.store.name}, ${o.store.address}` : 'Collect from a KDC+ partner pharmacy near your address') : addressLine(o.address) || '—'}</span>
              </li>
              <li className="flex gap-3">
                <Clock className="mt-0.5 size-4 shrink-0 text-ink-400" />
                <span>{delivered && o.deliveredAt ? `${stages[4]} ${dateTime(o.deliveredAt)}` : stopped || lapsed ? `Was booked for ${slotText}` : unpaid ? `Slot: ${slotText}, once paid` : `Slot: ${slotText}`}</span>
              </li>
              <li className="flex gap-3">
                <Package className="mt-0.5 size-4 shrink-0 text-ink-400" />
                <span>{o.pharmacy ? `${stopped ? 'Was with' : pickup ? 'Packed by' : 'Dispatched from'} ${pharmacyName(o.pharmacy)}` : stopped || lapsed ? 'No pharmacy was assigned' : 'A KDC+ partner pharmacy is assigned once your order is confirmed'}</span>
              </li>
              <li className="flex gap-3">
                <Wallet className="mt-0.5 size-4 shrink-0 text-ink-400" />
                <span>{cod ? (stopped ? `${payLater} · not charged` : payLater) : unpaid ? 'Online · not paid yet' : lapsed ? 'Online · not charged' : (o.paidVia ?? 'Online')}</span>
              </li>
              <li className="flex gap-3">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ink-400" />
                <span>
                  {!o.rxRequired ? 'No prescription needed' : o.rxVerified ? 'Prescription verified by the pharmacist' : stopped || lapsed ? 'Prescription not checked (order closed)' : unpaid ? 'Your prescription is checked once the order is paid' : 'Prescription being checked by the pharmacist'}
                  {o.rxRequired && !o.rxVerified && !stopped && !lapsed && !unpaid ? (
                    <>
                      {' '}
                      <Badge tone="caution">In review</Badge>
                    </>
                  ) : null}
                </span>
              </li>
            </ul>
          </Section>
          {!delivered && !stopped && !lapsed ? (
            <div className="rounded-card bg-white p-5 text-body-sm text-ink-600 shadow-tile">
              {canPatientCancel(o) ? <CancelOrder o={o} onDone={res.reload} /> : null}
              <p className="font-semibold text-ink-900">{out || failed ? `Need help with this ${pickup ? 'order' : 'delivery'}?` : canPatientCancel(o) ? 'Need to change this order?' : 'Need to change or cancel this order?'}</p>
              <p className="mt-1">
                {failed ? 'Our support team can help arrange the next delivery or correct the address.' : pickup ? 'Our support team can help.' : out ? 'It’s already with the delivery partner; our support team can still help.' : 'Our support team can help before it’s out for delivery.'}{' '}
                {support ? (
                  <a href={`tel:${support.replace(/\s+/g, '')}`} className="font-semibold text-brand-700 hover:underline">
                    Call {support}
                  </a>
                ) : null}
                {support ? ' or ' : ''}
                <Link href="/my/help" className="font-semibold text-brand-700 hover:underline">
                  get help
                </Link>
                .
              </p>
            </div>
          ) : null}
        </aside>
      </div>
    </>
  )
}

/** Where a store-pickup order is collected: the pharmacy, its address, phone and directions. */
function PickupStore({ store, ready }: { store: NonNullable<PlacedOrder['store']>; ready: boolean }) {
  const phone = store.phone?.replace(/[^\d+]/g, '')
  return (
    <Section title={ready ? 'Ready to collect' : 'Collect from'}>
      <p className="font-semibold text-ink-900">{store.name}</p>
      <p className="mt-0.5 text-body-sm text-ink-600">{store.address}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button asChild size="sm" variant="secondary">
          <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${store.name}, ${store.address}`)}`} target="_blank" rel="noreferrer">
            <MapPin />
            Directions
          </a>
        </Button>
        {phone ? (
          <Button asChild size="sm" variant="secondary">
            <a href={`tel:${phone}`}>
              <Phone />
              Call {store.phone}
            </a>
          </Button>
        ) : null}
      </div>
    </Section>
  )
}

/** Out for delivery (or ready for pickup): the code to give the rider at the door or the pharmacy at the counter (big, copyable), and the rider to call. */
function OutForDelivery({ o, support }: { o: PlacedOrder; support: string | null }) {
  const [copied, setCopied] = useState(false)
  const rider = o.rider?.name ? o.rider : null
  const otp = o.deliveryOtp ?? null
  const label = isPickup(o) ? 'Pickup code' : 'Delivery code'
  const copy = async () => {
    if (!otp) return
    try {
      await navigator.clipboard.writeText(otp)
      setCopied(true)
      toast.success(`${label} copied`)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.message(`Your ${label.toLowerCase()} is ${otp}`)
    }
  }
  if (!otp && !o.deliveryCodeLocked && !rider) return null
  return (
    <section aria-label={label} className="overflow-hidden rounded-card bg-white shadow-card ring-1 ring-inset ring-brand-100">
      {otp ? (
        <div className="flex flex-wrap items-center gap-5 p-5 sm:p-6">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-caption font-bold tracking-[0.08em] text-brand-700 uppercase">
              <KeyRound className="size-4" />
              {label}
            </p>
            <p className="tnum mt-2 flex gap-2" aria-label={`${label} ${otp.split('').join(' ')}`} data-testid="delivery-code">
              {otp.split('').map((d, i) => (
                <span key={i} aria-hidden className="grid h-14 w-12 place-items-center rounded-tile bg-brand-50 font-display text-[28px] leading-none font-bold text-brand-900 ring-1 ring-inset ring-brand-100">
                  {d}
                </span>
              ))}
            </p>
            <p className="mt-3 text-body-sm text-ink-600">{isPickup(o) ? 'Give this code at the pharmacy counter when you collect your medicines.' : 'Share this code with the delivery partner only when you receive your order.'}</p>
          </div>
          <Button variant="secondary" onClick={() => void copy()} aria-label={`Copy ${label.toLowerCase()}`}>
            {copied ? <Check /> : <Copy />}
            {copied ? 'Copied' : 'Copy code'}
          </Button>
        </div>
      ) : o.deliveryCodeLocked ? (
        <div className="flex items-start gap-3 p-5 sm:p-6" role="status">
          <Lock className="mt-0.5 size-5 shrink-0 text-caution-700" />
          <div className="min-w-0 flex-1 text-body-sm text-ink-700">
            <p className="font-semibold text-ink-900">Your {label.toLowerCase()} is locked</p>
            <p className="mt-0.5">
              A wrong code was entered too many times. Contact KDC+ support and we’ll send you a new code{support ? ` (${support})` : ''}. Don’t share a code with anyone until your medicines are in your hands.
            </p>
          </div>
        </div>
      ) : null}
      {rider ? (
        <div className={`flex items-center gap-3 px-5 py-4 sm:px-6 ${otp || o.deliveryCodeLocked ? 'border-t border-ink-50 bg-ink-50/50' : ''}`}>
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 text-body-sm font-bold text-brand-700" aria-hidden>
            {rider.name
              .split(' ')
              .filter(Boolean)
              .map((p) => p[0])
              .join('')
              .slice(0, 2)
              .toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-body-sm font-bold text-ink-900">{rider.name}</span>
            <span className="block text-caption text-ink-400">Delivery partner · on the way</span>
          </span>
          {rider.mobile ? (
            <Button asChild size="sm" className="shadow-cta">
              <a href={`tel:+91${rider.mobile.replace(/\D/g, '').slice(-10)}`} aria-label={`Call ${rider.name}`}>
                <Phone />
                Call
              </a>
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

const OUTCOME: Record<string, { label: string; tone: 'vital' | 'caution' | 'brand' }> = {
  delivered: { label: 'Delivered', tone: 'vital' },
  failed: { label: 'Not delivered', tone: 'caution' },
  out: { label: 'On the way', tone: 'brand' },
}

/** Each time the order went out, and how it ended. */
function AttemptsHistory({ attempts }: { attempts: DeliveryAttempt[] }) {
  return (
    <Section title="Delivery attempts">
      <ol className="divide-y divide-ink-50">
        {[...attempts]
          .sort((a, b) => a.attempt - b.attempt)
          .map((a) => {
            const o = OUTCOME[a.outcome] ?? { label: a.outcome, tone: 'brand' as const }
            return (
              <li key={a.attempt} className="flex flex-wrap items-start gap-3 py-3 first:pt-0 last:pb-0">
                <span className="tnum grid size-8 shrink-0 place-items-center rounded-full bg-ink-50 text-caption font-bold text-ink-600">{a.attempt}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-body-sm font-semibold text-ink-900">
                    Attempt {a.attempt}
                    {a.outAt ? <span className="font-normal text-ink-500"> · out {dateTime(a.outAt)}</span> : null}
                  </span>
                  {a.outcome === 'failed' ? <span className="block text-caption text-ink-500">{a.reason ? `Reason: ${a.reason}` : 'The rider couldn’t complete it'}</span> : null}
                  {a.endedAt && a.outcome !== 'out' ? <span className="tnum block text-caption text-ink-400">{dateTime(a.endedAt)}</span> : null}
                </span>
                <Badge tone={o.tone} dot={a.outcome === 'out'}>
                  {o.label}
                </Badge>
              </li>
            )
          })}
      </ol>
    </Section>
  )
}

/**
 * "Cancel order" (the app's CancelOrderSheet): before the pharmacy packs it. An optional reason, what
 * happens to the money, then the server cancels it; once packed it answers 409 with its message.
 */
function CancelOrder({ o, onDone }: { o: PlacedOrder; onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [other, setOther] = useState('')
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)
  // Paid online already: refunded in full. Cash on delivery or not paid yet: nothing was charged.
  const refund = o.paymentMethod === 'online' && !o.paymentRequired && o.status !== 'pending_payment' ? num(o.bill.total) : 0
  const close = () => {
    if (busy) return
    setOpen(false)
    setRefused(null)
  }
  const cancel = async () => {
    if (busy) return
    setBusy(true)
    try {
      const said = reason === 'Other' ? other.trim() : reason || undefined
      const done = await cancelPharmacyOrder(o.code, said)
      const back = num(done.cancellation?.refundAmount ?? 0)
      toast.success('Order cancelled', { description: back > 0 ? `${rupees(back)} is being refunded to your original payment method.` : 'Nothing has been charged.' })
      setOpen(false)
      onDone()
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setRefused(e.message)
      else toast.error(errorText(e))
      onDone()
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button variant="secondary" className="mb-4 w-full text-critical-700" onClick={() => setOpen(true)}>
        <XCircle />
        Cancel order
      </Button>
      <Dialog open={open} onOpenChange={(v) => (v ? setOpen(true) : close())}>
        <DialogContent title="Cancel this order?" description={refused ? undefined : 'A cancelled order can’t be reopened.'}>
          <DialogBody className="space-y-4 text-body-sm text-ink-600">
            {refused ? (
              <p className="rounded-tile bg-caution-50 p-3 text-caution-700" role="alert">
                <span className="font-semibold">This order can’t be cancelled here. </span>
                {refused}{' '}
                <Link href="/my/help" className="font-semibold underline">Get help</Link>
              </p>
            ) : (
              <>
                <p>
                  {refund > 0
                    ? `The pharmacy is told to stop, and ${rupees(refund)} goes back to your original payment method in full (usually 5–7 working days).`
                    : 'The pharmacy is told to stop. Nothing has been charged, so there’s nothing to refund.'}
                </p>
                <div>
                  <p className="mb-2 text-caption font-semibold text-ink-500">Why are you cancelling? (optional)</p>
                  <ChoiceChips label="Reason" options={CANCEL_REASONS.map((r) => ({ value: r, label: r }))} value={reason} onChange={setReason} allowClear />
                </div>
                {reason === 'Other' ? <Input aria-label="Your reason" value={other} onChange={(e) => setOther(e.target.value.slice(0, 255))} placeholder="Tell us why (optional)" className="h-11" /> : null}
              </>
            )}
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onClick={close} disabled={busy}>
              {refused ? 'Close' : 'Keep order'}
            </Button>
            {refused ? null : (
              <Button variant="destructive" onClick={() => void cancel()} disabled={busy} aria-busy={busy}>
                {busy ? <Loader2 className="animate-spin" /> : null}
                Yes, cancel order
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
