'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Ban, Bike, CheckCircle2, ChevronRight, Download, FileCheck2, FileText, Hand, PackageX, Pencil, RotateCcw, ScrollText, ShieldAlert, Undo2, Warehouse, XCircle } from 'lucide-react'
import { ErrorState, KV, PageHeader, Panel, SectionTitle, StatusBadge, statusLabel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { saveBlob } from '@/lib/api/http'
import { dateTime, humanize, rupee } from '@/lib/format'
import { MAX_DELIVERY_ATTEMPTS, proofFile } from '@/services/portal/delivery'
import type { PortalOrder, RxRef } from '@/services/portal/pharmacy'
import { OrderLines } from '../pharmacy/OrderLines'
import { canCancel, canTake, needsVerify, nextStep, orderActions } from './order-actions'
// Wave 1D: the order's documents (invoice, packing slip, labels).
import { OrderDocuments } from './OrderDocuments'
import { PackPicker, type PackChoice } from './PackPicker'
import { useStoreCaps, useStoreScope } from './store-scope'
// Wave 2: intake and delivery actions and read-outs (Partner portal only).
import { PHARMACIST_REQUIRED, wave2Actions } from './delivery-actions'
// Wave 4: the recall flag and re-pick prompt (Partner portal).
import { OrderRecallFlag } from './recalls/OrderRecallFlag'
import { CodeState, DeclineHistory, DeliveryAttempts, OrderStatusBadge, OrderTimeline, ProofPhoto, RiderLine, SlaChip, cashText, rxRecordItems } from './order-wave2'
// Wave 5: substitution / partial fulfilment proposals (Partner portal only).
import { OrderChangesPanel } from './changes/OrderChangesPanel'

export function PharmacyOrderDetailScreen({ code }: { code: string }) {
  const router = useRouter()
  const { orders, href, apiBase } = useStoreScope()
  const caps = useStoreCaps()
  const fetchOrder = useCallback(() => orders.getOrder(code), [orders, code])
  const res = useResource(fetchOrder, code)
  // The latest version after an action, until the next load.
  const [updated, setUpdated] = useState<PortalOrder | null>(null)
  const order = updated && updated.id === res.data?.id ? updated : res.data
  const actions = orderActions(orders, (o) => setUpdated(o))
  const [pack, setPack] = useState<PackChoice>({ valid: true })
  const [pharmacistBlocked, setPharmacistBlocked] = useState<string | null>(null)
  // Declined: the order has left this store.
  const w2 = wave2Actions(
    (o) => {
      setPharmacistBlocked(null)
      if (o) setUpdated(o)
      else router.push(href('/orders'))
    },
    { onPharmacistBlock: (message) => setPharmacistBlocked(message || PHARMACIST_REQUIRED), base: apiBase },
  )
  const proofId = order?.ops.delivery.proofFileId ?? null
  const loadProof = useCallback(() => proofFile(code, proofId ?? 0, apiBase), [code, proofId, apiBase])

  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!order) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  // Read-only admins (pharmacy.view) see the order but can't move it.
  const next = canTake(caps, nextStep(order))
  const verify = caps.verifyRx && needsVerify(order)
  const portal = caps.intake
  // Wave 3: the KDC+ Store has the delivery routes too (not intake).
  const wave2 = portal || caps.delivery
  const ops = order.ops
  const intake = ['placed', 'confirmed', 'packed'].includes(order.status)
  // In the portal, sending out and delivering have their own routes (rider, delivery code); advance only confirms and packs.
  const advanceTo = wave2 && (next === 'out_for_delivery' || next === 'delivered') ? null : next
  const s = order.status
  const canDispatch = wave2 && caps.deliveryEdit && s === 'packed' && (!caps.ownDeliveries || ops.riderStaffId === null)
  // A KDC+ delivery agent records deliver / failed in their app (the portal routes refuse it).
  const fleet = ops.riderKind === 'fleet'
  const out = wave2 && caps.deliveryEdit && s === 'out_for_delivery' && !fleet
  const failed = wave2 && s === 'delivery_failed'
  const showDelivery = wave2 && (caps.deliveryView || caps.deliveryEdit) && (ops.delivery.attempts > 0 || ['packed', 'out_for_delivery', 'delivery_failed'].includes(s))
  return (
    <>
      <Link href={href('/orders')} className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
        <ArrowLeft className="size-3.5" />
        All orders
      </Link>
      <PageHeader
        title={order.id}
        description={`Placed ${dateTime(order.placedAt)}`}
        actions={
          <>
            {portal ? <SlaChip order={order} full /> : null}
            {wave2 ? <OrderStatusBadge status={s} /> : <StatusBadge status={s} />}
            {portal && caps.decline && intake ? <Button variant="destructive-soft" onClick={() => w2.decline(order)}><Undo2 />Hand back</Button> : null}
            {caps.cancelOrders && canCancel(order) ? <Button variant="destructive-soft" onClick={() => (portal ? w2.cancel(order) : actions.cancel(order))}><Ban />Cancel</Button> : null}
            {verify ? <Button variant="destructive-soft" onClick={() => actions.reject(order)}><XCircle />Reject prescription</Button> : null}
            {verify ? <Button variant="secondary" onClick={() => (portal ? w2.verify(order, caps.editPrescriber) : actions.verify(order))}><FileCheck2 />Verify prescription</Button> : null}
            {portal && caps.accept && intake && !ops.accepted ? <Button variant={advanceTo ? 'secondary' : 'primary'} onClick={() => void w2.accept(order)}><Hand />Accept</Button> : null}
            {advanceTo ? (
              <Button onClick={() => void actions.advance(order, advanceTo === 'packed' ? pack.batches : undefined)} disabled={advanceTo === 'packed' && !pack.valid} title={advanceTo === 'packed' && !pack.valid ? 'Pick batches for every item first' : undefined}>
                <ChevronRight />
                {advanceTo === 'packed' ? 'Mark packed' : `Move to ${statusLabel(advanceTo).toLowerCase()}`}
              </Button>
            ) : null}
            {canDispatch ? <Button onClick={() => w2.dispatch(order, caps.ownDeliveries)}><Bike />{caps.ownDeliveries ? 'Take it out' : 'Send out for delivery'}</Button> : null}
            {out ? <Button variant="secondary" onClick={() => w2.failed(order)}><PackageX />Delivery failed</Button> : null}
            {out && !ops.delivery.codeLocked ? <Button variant="success" onClick={() => w2.deliver(order)}><CheckCircle2 />Deliver</Button> : null}
            {failed && caps.deliveryApprove ? <Button variant="destructive-soft" onClick={() => w2.returnToStore(order)}><Warehouse />Return to store</Button> : null}
            {failed && caps.deliveryEdit && ops.delivery.attempts < MAX_DELIVERY_ATTEMPTS ? <Button onClick={() => w2.reattempt(order, caps.ownDeliveries)}><RotateCcw />Send out again</Button> : null}
          </>
        }
      />
      <OrderRecallFlag orderCode={order.id} status={s} />
      {verify ? (
        <p className="mb-4 rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700" role="status">
          This order has prescription medicines. Check the prescription below, then verify it (and confirm the order) or reject it (which cancels the order).
        </p>
      ) : null}
      {pharmacistBlocked ? (
        <p className="mb-4 flex items-start gap-2 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700" role="alert">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {pharmacistBlocked}
        </p>
      ) : null}
      {failed ? (
        <p className="mb-4 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700" role="status">
          {ops.delivery.attempts < MAX_DELIVERY_ATTEMPTS
            ? `Delivery attempt ${ops.delivery.attempts} of ${MAX_DELIVERY_ATTEMPTS} failed. Send it out again, or return it to the store.`
            : `All ${MAX_DELIVERY_ATTEMPTS} delivery attempts failed. Return it to the store.`}
        </p>
      ) : null}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="space-y-4">
          {portal ? <OrderChangesPanel order={order} onOrderChanged={() => { setUpdated(null); res.reload() }} /> : null}
          {advanceTo === 'packed' ? <PackPicker key={`${order.id}:${order.status}`} code={order.id} onChange={setPack} /> : null}
          {/* Wave 1D: documents by stage (print / download) */}
          <OrderDocuments order={order} />
          {wave2 && !ops.legacy ? (
            <Panel title="Progress" description={ops.sla?.late ? (ops.sla.lateLabel ?? 'Late') : undefined}>
              <OrderTimeline order={order} />
            </Panel>
          ) : null}
          <Panel title="Order">
            <KV
              items={[
                ['Patient', order.patientName],
                ['Deliver to', order.address || '—'],
                ['Delivery slot', order.deliverySlot ?? '—'],
                ['Payment', [order.paymentMethod === 'cod' ? 'Cash on delivery' : order.paymentMethod ? 'Online' : null, order.paymentStatus ? humanize(order.paymentStatus) : null].filter(Boolean).join(' · ') || '—'],
                ['Rider', order.rider ? `${order.rider}${order.riderMobile ? `, +91 ${order.riderMobile}` : ''}` : 'Not assigned'],
                ['Prescription', order.rxRequired ? (order.rxVerified ? 'Verified' : 'Awaiting verification') : 'Not required'],
                ...(order.cancelReason ? ([['Cancellation', order.cancelReason]] as [string, string][]) : []),
                ...(order.deliveredAt ? ([['Delivered', dateTime(order.deliveredAt)]] as [string, string][]) : []),
              ]}
            />
            <SectionTitle className="mt-5">Items</SectionTitle>
            <OrderLines lines={order.lines} />
            <SectionTitle className="mt-5">Bill</SectionTitle>
            <dl className="tnum space-y-1 text-body-sm">
              <div className="flex justify-between"><dt className="text-ink-500">Subtotal</dt><dd>{rupee(order.subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">KDC+ Plus saving</dt><dd>{order.memberSaving ? `−${rupee(order.memberSaving)}` : '—'}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Delivery</dt><dd>{order.delivery ? rupee(order.delivery) : 'Free'}</dd></div>
              <div className="flex justify-between border-t border-ink-50 pt-1 font-medium text-ink-900"><dt>Total</dt><dd>{rupee(order.total)}</dd></div>
            </dl>
          </Panel>
          {order.history.length ? (
            <Panel title="History">
              <ol className="space-y-2 text-body-sm">
                {order.history.map((h, i) => (
                  <li key={i} className="flex flex-wrap justify-between gap-x-3">
                    <span className="text-ink-800">{statusLabel(h.to)}{h.reason ? <span className="text-ink-400"> · {h.reason}</span> : null}</span>
                    <span className="tnum text-caption text-ink-400">{dateTime(h.at)}</span>
                  </li>
                ))}
              </ol>
            </Panel>
          ) : null}
          {showDelivery ? (
            <Panel title="Delivery" description={ops.delivery.attempts ? `${ops.delivery.attempts} of ${MAX_DELIVERY_ATTEMPTS} attempts used` : undefined}>
              <div className="space-y-3">
                {ops.rider && ['out_for_delivery', 'delivery_failed'].includes(s) ? <p className="text-body-sm"><RiderLine ops={ops} status={s} /></p> : null}
                {fleet && s === 'out_for_delivery' ? <p className="rounded-chip bg-vital-50 px-3 py-2 text-caption text-vital-700">The KDC+ agent records the delivery, or a failed attempt, in the KDC+ Agent app.</p> : null}
                {fleet && s === 'delivery_failed' ? <p className="rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700">The KDC+ agent brings the parcel back to the store. Record the return when it’s here, or send it out again.</p> : null}
                <CodeState ops={ops} status={s} />
                <DeliveryAttempts attempts={ops.deliveryAttempts} />
                {ops.delivery.deliveredTo || ops.cash ? (
                  <KV
                    items={[
                      ...(ops.delivery.deliveredTo ? ([['Handed to', ops.delivery.deliveredTo]] as [string, string][]) : []),
                      ...(ops.cash ? ([['Cash collected', cashText(ops) ?? '—']] as [string, string][]) : []),
                    ]}
                  />
                ) : null}
                {ops.delivery.proofFileId && caps.deliveryView ? (
                  <div>
                    <SectionTitle>Proof of delivery</SectionTitle>
                    <ProofPhoto load={loadProof} />
                  </div>
                ) : null}
              </div>
            </Panel>
          ) : null}
          {ops.declines.length ? (
            <Panel title="Handed back before" description="Pharmacies that declined this order.">
              <DeclineHistory declines={ops.declines} />
            </Panel>
          ) : null}
        </div>
        <div className="space-y-4">
          {portal && order.rxRequired ? (
            <Panel title="Prescription record" actions={caps.editPrescriber && !['cancelled', 'returned'].includes(s) ? <Button variant="ghost" size="sm" onClick={() => w2.prescriber(order)}><Pencil />Prescriber</Button> : null}>
              <KV items={rxRecordItems(ops)} />
            </Panel>
          ) : null}
          <Panel title="Prescriptions" description={order.rxRequired ? undefined : 'No prescription medicines in this order.'}>
            {order.prescriptions.length ? (
              <div className="space-y-4">
                {order.prescriptions.map((p, i) => (caps.viewRx || p.kind === 'kdc' ? <RxItem key={i} code={order.id} rx={p} /> : <p key={i} className="text-body-sm text-ink-500">An uploaded prescription is attached. Your account can’t open prescription files.</p>))}
              </div>
            ) : (
              <p className="text-body-sm text-ink-500">No prescription attached.</p>
            )}
          </Panel>
        </div>
      </div>
    </>
  )
}

/** A KDC+ prescription (named by code) or an uploaded file, opened in place. */
function RxItem({ code, rx }: { code: string; rx: RxRef }) {
  if (rx.kind === 'kdc') {
    return (
      <div className="flex items-start gap-3 rounded-tile p-3 ring-1 ring-ink-100">
        <ScrollText className="mt-0.5 size-5 shrink-0 text-brand-600" aria-hidden />
        <div>
          <p className="font-medium text-ink-800">KDC+ prescription {rx.code ?? ''}</p>
          <p className="text-caption text-ink-500">Issued by a KDC+ doctor; it covers the medicines it lists.</p>
        </div>
      </div>
    )
  }
  return <UploadViewer code={code} fileId={rx.fileId} name={rx.name} />
}

function UploadViewer({ code, fileId, name }: { code: string; fileId: number | string; name: string | null }) {
  const { orders } = useStoreScope()
  const [file, setFile] = useState<{ url: string; type: string; blob: Blob; name: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let alive = true
    let url: string | null = null
    orders.prescriptionFile(code, fileId).then(
      ({ blob, name: served }) => {
        if (!alive) return
        url = URL.createObjectURL(blob)
        setFile({ url, type: blob.type, blob, name: served ?? name ?? `prescription-${fileId}` })
        setError(null)
      },
      (e) => alive && setError(errorText(e)),
    )
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [orders, code, fileId, name, tick])

  const label = name ?? `Uploaded prescription ${fileId}`
  return (
    <figure className="rounded-tile ring-1 ring-ink-100">
      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-50 px-3 py-2">
        <span className="flex min-w-0 items-center gap-2 text-body-sm font-medium text-ink-800">
          <FileText className="size-4 shrink-0 text-ink-400" aria-hidden />
          <span className="truncate">{label}</span>
        </span>
        {file ? (
          <Button variant="ghost" size="sm" onClick={() => saveBlob(file.blob, file.name)}>
            <Download />
            Download
          </Button>
        ) : null}
      </figcaption>
      <div className="p-3">
        {error ? (
          <div className="text-body-sm text-critical-700" role="alert">
            {error}{' '}
            <button type="button" className="font-medium underline" onClick={() => setTick((t) => t + 1)}>Try again</button>
          </div>
        ) : !file ? (
          <Skeleton className="h-64 w-full" />
        ) : file.type.startsWith('image/') ? (
          // A blob: URL from the backend, not a static asset: next/image can't optimise it.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={file.url} alt={label} className="mx-auto max-h-[70vh] w-auto rounded-chip" />
        ) : file.type === 'application/pdf' ? (
          <iframe src={file.url} title={label} className="h-[70vh] w-full rounded-chip" />
        ) : (
          <p className="text-body-sm text-ink-500">This file can’t be shown here. Download it to view.</p>
        )}
      </div>
    </figure>
  )
}
