'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Ban, Bike, CheckCircle2, ChevronRight, Download, FileCheck2, FileText, Hand, History, ListChecks, PackageX, Pencil, Pill, RotateCcw, ScrollText, ShieldAlert, Store, Undo2, UserRound, Warehouse, XCircle } from 'lucide-react'
import { ErrorState, KV, SectionTitle, StatusBadge, statusLabel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { saveBlob } from '@/lib/api/http'
import { MAX_DELIVERY_ATTEMPTS, proofFile } from '@/services/portal/delivery'
import type { PortalOrder, RxRef } from '@/services/portal/pharmacy'
import { canCancel, canTake, needsVerify, nextStep, orderActions } from './order-actions'
// Wave 1D: the order's documents (invoice, packing slip, labels).
import { OrderDocuments } from './OrderDocuments'
import { ActivityFeed, ItemsTable, OrderHero, PatientCard, Section } from './order-detail-parts'
import { PackPicker, type PackChoice } from './PackPicker'
import { useStoreCaps, useStoreScope } from './store-scope'
import { PatientMobileReveal } from '../pharmacy/PatientMobileReveal'
// Wave 2: intake and delivery actions and read-outs (Partner portal only).
import { PHARMACIST_REQUIRED, wave2Actions } from './delivery-actions'
// Wave 4: the recall flag and re-pick prompt (Partner portal).
import { OrderRecallFlag } from './recalls/OrderRecallFlag'
import { CodeState, DeclineHistory, DeliveryAttempts, OrderStatusBadge, OrderTimeline, ProofPhoto, RiderLine, SlaChip, cashText, rxRecordItems } from './order-wave2'
// Wave 5: substitution / partial fulfilment proposals (Partner portal only).
import { OrderChangesPanel } from './changes/OrderChangesPanel'

export function PharmacyOrderDetailScreen({ code }: { code: string }) {
  const router = useRouter()
  const { orders, href, apiBase, kind } = useStoreScope()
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
  const pickup = order.fulfilment === 'pickup'
  const canDispatch = wave2 && caps.deliveryEdit && s === 'packed' && (!caps.ownDeliveries || ops.riderStaffId === null)
  // A KDC+ delivery agent records a failed attempt in their app (they have the parcel); the delivery
  // itself the store may complete too, with the patient's code.
  const fleet = ops.riderKind === 'fleet'
  const out = wave2 && caps.deliveryEdit && s === 'out_for_delivery'
  const failed = wave2 && s === 'delivery_failed'
  const showDelivery = wave2 && (caps.deliveryView || caps.deliveryEdit) && (ops.delivery.attempts > 0 || ['packed', 'out_for_delivery', 'delivery_failed'].includes(s))
  const headerActions = (
    <>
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
      {canDispatch && pickup ? <Button onClick={() => w2.readyForPickup(order)}><Store />Ready for pickup</Button> : null}
      {canDispatch && !pickup ? <Button onClick={() => w2.dispatch(order, caps.ownDeliveries)}><Bike />{caps.ownDeliveries ? 'Take it out' : 'Send out for delivery'}</Button> : null}
      {out && !fleet && !pickup ? <Button variant="secondary" onClick={() => w2.failed(order)}><PackageX />Delivery failed</Button> : null}
      {out && pickup ? <Button variant="destructive-soft" onClick={() => w2.notCollected(order)}><PackageX />Not collected</Button> : null}
      {out && !ops.delivery.codeLocked ? <Button variant="success" onClick={() => w2.deliver(order)}><CheckCircle2 />{pickup ? 'Hand over with code' : 'Deliver with code'}</Button> : null}
      {failed && caps.deliveryApprove ? <Button variant="destructive-soft" onClick={() => w2.returnToStore(order)}><Warehouse />Return to store</Button> : null}
      {failed && caps.deliveryEdit && ops.delivery.attempts < MAX_DELIVERY_ATTEMPTS ? <Button onClick={() => w2.reattempt(order, caps.ownDeliveries)}><RotateCcw />Send out again</Button> : null}
    </>
  )
  return (
    <>
      <nav className="mb-3 flex items-center gap-1.5 text-caption text-ink-400" aria-label="Breadcrumb">
        <Link href={href('/orders')} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
          <ArrowLeft className="size-3.5" />
          Orders
        </Link>
        <ChevronRight className="size-3" aria-hidden />
        <span className="tnum text-ink-600">{order.id}</span>
      </nav>
      <OrderHero
        order={order}
        status={wave2 ? <OrderStatusBadge status={s} pickup={pickup} cancelReason={order.cancelReason} /> : <StatusBadge status={s} />}
        sla={portal ? <SlaChip order={order} full /> : null}
        actions={headerActions}
      />
      <OrderRecallFlag orderCode={order.id} status={s} />
      {verify ? (
        <p className="mb-4 flex items-start gap-2 rounded-tile bg-caution-50 px-4 py-3 text-body-sm text-caution-800 ring-1 ring-caution-100" role="status">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          This order has prescription medicines. Check the prescription, then verify it (and move the order to confirmed) or reject it (which cancels the order).
        </p>
      ) : null}
      {pharmacistBlocked ? (
        <p className="mb-4 flex items-start gap-2 rounded-tile bg-critical-50 px-4 py-3 text-body-sm text-critical-700 ring-1 ring-critical-100" role="alert">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {pharmacistBlocked}
        </p>
      ) : null}
      {failed ? (
        <p className="mb-4 flex items-start gap-2 rounded-tile bg-critical-50 px-4 py-3 text-body-sm text-critical-700 ring-1 ring-critical-100" role="status">
          <PackageX className="mt-0.5 size-4 shrink-0" aria-hidden />
          {ops.delivery.attempts < MAX_DELIVERY_ATTEMPTS
            ? `Delivery attempt ${ops.delivery.attempts} of ${MAX_DELIVERY_ATTEMPTS} failed. Send it out again, or return it to the store.`
            : `All ${MAX_DELIVERY_ATTEMPTS} delivery attempts failed. Return it to the store.`}
        </p>
      ) : null}
      {out && fleet ? (
        <p className="mb-4 flex items-start gap-2 rounded-tile bg-vital-50 px-4 py-3 text-body-sm text-vital-800 ring-1 ring-vital-100" role="status">
          <Bike className="mt-0.5 size-4 shrink-0" aria-hidden />
          A KDC+ delivery agent is taking this order and records the delivery in the KDC+ Agent app. If the patient shares their delivery code with you, complete it here with Deliver with code.
        </p>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        {/* Main column: what's in it, how it went out, what happened. */}
        <div className="min-w-0 space-y-5">
          {portal ? <OrderChangesPanel order={order} onOrderChanged={() => { setUpdated(null); res.reload() }} /> : null}
          {advanceTo === 'packed' ? <PackPicker key={`${order.id}:${order.status}`} code={order.id} onChange={setPack} /> : null}
          <Section icon={Pill} title="Items and bill" description={`${order.lines.length} ${order.lines.length === 1 ? 'medicine' : 'medicines'} · batches packed first-expiry-first`}>
            <ItemsTable order={order} />
          </Section>
          {showDelivery ? (
            <Section icon={Bike} title="Delivery" description={ops.delivery.attempts ? `${ops.delivery.attempts} of ${MAX_DELIVERY_ATTEMPTS} attempts used` : 'Not sent out yet'}>
              <div className="space-y-4">
                {ops.rider && ['out_for_delivery', 'delivery_failed'].includes(s) ? <p className="text-body-sm"><RiderLine ops={ops} status={s} /></p> : null}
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
            </Section>
          ) : null}
          {order.history.length ? (
            <Section icon={History} title="Activity" description="Everything that happened to this order, newest first">
              <ActivityFeed history={order.history} />
            </Section>
          ) : null}
          {ops.declines.length ? (
            <Section icon={Undo2} title="Handed back before" description="Pharmacies that declined this order.">
              <DeclineHistory declines={ops.declines} />
            </Section>
          ) : null}
        </div>

        {/* Side column: who and where, the full timeline, paperwork. */}
        <aside className="min-w-0 space-y-5 xl:sticky xl:top-4 xl:self-start">
          <Section icon={UserRound} title="Patient and delivery">
            <PatientCard order={order} mobile={kind === 'admin' && order.patientMobile ? <PatientMobileReveal code={order.id} mobile={order.patientMobile} /> : undefined} />
          </Section>
          {wave2 && !ops.legacy ? (
            <Section icon={ListChecks} title="Timeline" description={ops.sla?.late ? (ops.sla.lateLabel ?? 'Late') : 'Each step with its time'}>
              <OrderTimeline order={order} />
            </Section>
          ) : null}
          <OrderDocuments order={order} />
          {portal && order.rxRequired ? (
            <Section icon={ScrollText} title="Prescription record" actions={caps.editPrescriber && !['cancelled', 'returned'].includes(s) ? <Button variant="ghost" size="sm" onClick={() => w2.prescriber(order)}><Pencil />Prescriber</Button> : null}>
              <KV items={rxRecordItems(ops)} />
            </Section>
          ) : null}
          <Section icon={FileCheck2} title="Prescriptions" description={order.rxRequired ? (order.rxVerified ? 'Verified' : 'Awaiting verification') : 'No prescription medicines in this order'}>
            {order.prescriptions.length ? (
              <div className="space-y-4">
                {order.prescriptions.map((p, i) => (caps.viewRx || p.kind === 'kdc' ? <RxItem key={i} code={order.id} rx={p} /> : <p key={i} className="text-body-sm text-ink-500">An uploaded prescription is attached. Your account can’t open prescription files.</p>))}
              </div>
            ) : (
              <p className="text-body-sm text-ink-500">No prescription attached.</p>
            )}
          </Section>
        </aside>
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

/** An uploaded prescription, shown in place. `load` fetches the file elsewhere (the admin order sheet); the store's route by default. */
export function UploadViewer({ code, fileId, name, load }: { code: string; fileId: number | string; name: string | null; load?: (code: string, fileId: number | string) => Promise<{ blob: Blob; name: string | null }> }) {
  const { orders } = useStoreScope()
  const fetchFile = load ?? orders.prescriptionFile
  const [file, setFile] = useState<{ url: string; type: string; blob: Blob; name: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let alive = true
    let url: string | null = null
    fetchFile(code, fileId).then(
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
  }, [fetchFile, code, fileId, name, tick])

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
