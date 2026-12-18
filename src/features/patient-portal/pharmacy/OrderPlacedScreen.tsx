'use client'
/** The order went through: what happens next, and the way to tracking. */
import Link from 'next/link'
import { useCallback } from 'react'
import { CheckCircle2, Clock, FileText, MapPin, PackageX, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { dateTime } from '@/lib/format'
import { CardSkeleton, EmptyState, PageHeader, rupees } from '@/features/patient-portal/ui/premium'
import { addressLine } from '@/services/portal/patient'
import { deliveryWindow, getPlacedOrder, isPickup, orderedAt } from '@/services/portal/patient-pharmacy'

export function OrderPlacedScreen({ code }: { code: string }) {
  const load = useCallback(() => getPlacedOrder(code), [code])
  const res = useResource(load, code)
  const o = res.data
  if (res.error)
    return res.errorStatus === 404 ? (
      <>
        <PageHeader title="Order not found" back={{ href: '/my/orders', label: 'Orders' }} />
        <EmptyState icon={<PackageX />} title="We couldn’t find this order" body={`There’s no order ${code} on your account. Check the link, or find it in your medicine orders.`} action={<Button asChild size="lg" className="shadow-cta"><Link href="/my/orders">Orders</Link></Button>} />
      </>
    ) : (
      <EmptyState title="We couldn’t load this order" body={res.error} action={<Button variant="secondary" onClick={res.reload}>Try again</Button>} />
    )
  if (!o) return <CardSkeleton rows={6} className="mx-auto max-w-2xl" />
  const track = `/my/orders/${encodeURIComponent(o.code)}`
  const cod = o.paymentMethod === 'cod'
  const pickup = isPickup(o)
  // Not paid yet (the bank is still confirming, or the payment window was closed): no promises until it is.
  const unpaid = o.status === 'pending_payment'
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <section className="rounded-card bg-white p-6 text-center shadow-card sm:p-8">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-vital-50 text-vital-600 ring-8 ring-vital-50/50">
          <CheckCircle2 className="size-9" />
        </span>
        <h1 className="mt-5 font-display text-title-lg font-extrabold text-ink-900">{unpaid ? 'Waiting for payment' : 'Order placed'}</h1>
        <p className="mt-1 text-body text-ink-500">
          {unpaid
            ? 'Your order is confirmed once the payment goes through. Follow it on the order page.'
            : o.rxRequired && !o.rxVerified
              ? 'Our registered pharmacist checks your prescription, then a partner pharmacy packs your medicines.'
              : 'A KDC+ partner pharmacy is getting your medicines ready.'}
        </p>
        <p className="tnum mt-3 text-body-sm font-semibold text-ink-700">{o.code}</p>
        <dl className="mt-6 grid gap-3 text-left sm:grid-cols-2">
          {[
            { Icon: Clock, k: pickup ? 'Collect between' : unpaid ? 'Delivery slot' : 'Arriving', v: unpaid ? `${deliveryWindow(o.deliverySlot)} · once paid` : deliveryWindow(o.deliverySlot) },
            { Icon: Wallet, k: cod ? (pickup ? 'Pay at the store' : 'Pay on delivery') : unpaid ? 'To pay' : 'Paid', v: `${rupees(o.bill.total)} · ${cod ? (pickup ? 'When you collect' : 'Cash on delivery') : unpaid ? 'Online' : (o.paidVia ?? 'Online')}` },
            pickup ? { Icon: MapPin, k: 'Collect from', v: o.store ? `${o.store.name}, ${o.store.address}` : 'We’ll send you the store’s address once a pharmacy accepts' } : { Icon: MapPin, k: 'Deliver to', v: addressLine(o.address) || '—' },
            { Icon: FileText, k: unpaid ? 'Ordered' : 'Placed', v: `${dateTime(orderedAt(o))} · ${o.lines.length} ${o.lines.length === 1 ? 'item' : 'items'}` },
          ].map(({ Icon, k, v }) => (
            <div key={k} className="flex gap-3 rounded-tile bg-ink-50/60 p-4">
              <Icon className="mt-0.5 size-4 shrink-0 text-ink-400" />
              <div className="min-w-0">
                <dt className="text-caption text-ink-400">{k}</dt>
                <dd className="text-body-sm font-medium text-ink-800">{v}</dd>
              </div>
            </div>
          ))}
        </dl>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
          <Button asChild size="lg" variant="secondary">
            <Link href="/my/pharmacy">Continue shopping</Link>
          </Button>
          <Button asChild size="lg" className="shadow-cta">
            <Link href={track}>Track order</Link>
          </Button>
        </div>
      </section>
    </div>
  )
}
