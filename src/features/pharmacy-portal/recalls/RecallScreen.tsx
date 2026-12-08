'use client'
import Link from 'next/link'
import { useCallback, useState } from 'react'
import { ArrowLeft, CheckCircle2, Lock, ShieldAlert, Undo2 } from 'lucide-react'
import { ErrorState, KV, PageHeader, Panel, StatRow, StatTile, StatusBadge, statusLabel } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { count, dateTime } from '@/lib/format'
import { act } from '@/lib/task'
import { SEVERITY_SHORT, SEVERITY_TONE, type Recall, type RecallOrder } from '@/services/portal/stock-control'
import { openForm } from '@/store/overlay.store'
import { ExpiryChip } from '../../inventory/shared'
import { inFlight } from '../../kdc-store/in-flight'
import { ReturnToSupplierDialog, type ReturnSource } from '../purchasing/ReturnToSupplierDialog'
import { useStoreCaps, useStoreScope } from '../store-scope'

const OUTCOME: Record<RecallOrder['outcome'], { label: string; tone: 'success' | 'danger' | 'pending' }> = {
  moved: { label: 'Moved to other stock', tone: 'success' },
  short: { label: 'Short: re-pick', tone: 'danger' },
  in_transit: { label: 'Out for delivery', tone: 'pending' },
}

/** One recall, as it affects this store: its batches here, the orders flagged for re-pick, acknowledgement and return. */
export function RecallScreen({ code }: { code: string }) {
  const { href, stock } = useStoreScope()
  const caps = useStoreCaps()
  const fetchRecall = useCallback(() => stock.getRecall(code), [stock, code])
  const res = useResource(fetchRecall, code)
  const [updated, setUpdated] = useState<Recall | null>(null)
  const [returning, setReturning] = useState<ReturnSource | null>(null)
  const r = updated && updated.code === res.data?.code ? updated : res.data

  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!r) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }
  const canAck = (caps.countEdit || caps.countApprove) && !r.acknowledged
  const returnable = r.batches.reduce((t, b) => t + b.returnable, 0)
  const canReturn = caps.poEdit && returnable > 0
  const repick = r.orders.filter((o) => o.needsRepick)
  const canClose = r.issuedHere && r.status === 'active' && caps.countApprove

  const close = () =>
    openForm<{ note: string }>({
      title: `Close ${r.code}?`,
      description: 'Marks the recall as done (e.g. the stock went back to the supplier). The batches stay recalled and can never be sold or received again.',
      fields: [{ name: 'note', label: 'Closing note', type: 'textarea', full: true, placeholder: 'e.g. 12 packs returned to the distributor, debit note DN-2041', validate: (v) => (String(v).length > 255 ? 'At most 255 characters.' : undefined) }],
      submitLabel: 'Close recall',
      onSubmit: async (v) => {
        setUpdated(await act(() => inFlight(`recall:close:${r.code}`, () => stock.closeRecall(r.code, v.note)), `${r.code} closed`))
      },
    })

  const acknowledge = () =>
    openForm<{ note: string }>({
      title: `Acknowledge ${r.code}?`,
      description: 'Tells KDC+ your store has seen the recall and is acting on it (once).',
      fields: [{ name: 'note', label: 'Note for KDC+', type: 'textarea', full: true, placeholder: 'e.g. 12 packs quarantined, return to the distributor booked', validate: (v) => (String(v).length > 255 ? 'At most 255 characters.' : undefined) }],
      submitLabel: 'Acknowledge',
      onSubmit: async (v) => {
        setUpdated(await act(() => inFlight(`recall:ack:${r.code}`, () => stock.acknowledgeRecall(r.code, v.note)), `${r.code} acknowledged`))
      },
    })

  return (
    <>
      <Link href={href('/recalls')} className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
        <ArrowLeft className="size-3.5" />
        Recalls
      </Link>
      <ReturnToSupplierDialog source={returning} onClose={() => setReturning(null)} onDone={(x) => x.created.length && res.reload()} />
      <PageHeader
        title={`${r.medicine.name || r.medicine.code}: recall ${r.code}`}
        description={[`Batches ${r.batchNumbers.join(', ')}`, `issued ${dateTime(r.createdAt)}`, r.reference ? `ref. ${r.reference}` : null].filter(Boolean).join(' · ')}
        actions={
          <>
            <StatusBadge label={SEVERITY_SHORT[r.severity] ?? r.severity} tone={SEVERITY_TONE[r.severity] ?? 'neutral'} />
            {r.status === 'closed' ? <StatusBadge label="Recall closed" tone="neutral" /> : null}
            {canReturn ? <Button variant="secondary" onClick={() => setReturning({ kind: 'recall', code: r.code, label: `${count(returnable)} free pack${returnable === 1 ? '' : 's'} of recalled ${r.medicine.name}` })}><Undo2 />Return to supplier</Button> : null}
            {canAck ? <Button onClick={acknowledge}><CheckCircle2 />Acknowledge</Button> : null}
            {canClose ? <Button variant="secondary" onClick={close}><Lock />Close recall</Button> : null}
          </>
        }
      />
      <div className={r.severity === 'class_i' ? 'mb-4 rounded-tile bg-critical-50 px-4 py-3 ring-1 ring-critical-100' : 'mb-4 rounded-tile bg-caution-50 px-4 py-3 ring-1 ring-caution-100'} role="note">
        <p className={r.severity === 'class_i' ? 'flex items-start gap-2 text-body-sm font-medium text-critical-800' : 'flex items-start gap-2 text-body-sm font-medium text-caution-800'}>
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{r.severityLabel || SEVERITY_SHORT[r.severity]}</span>
        </p>
        <p className="mt-1 pl-6 text-body-sm whitespace-pre-line text-ink-700">{r.reason}</p>
      </div>
      {r.acknowledged ? (
        <p className="mb-4 rounded-chip bg-vital-50 px-3 py-2 text-caption text-vital-700" role="status">Acknowledged {dateTime(r.acknowledgedAt)}{r.acknowledgedBy ? ` by ${r.acknowledgedBy}` : ''}{r.ackNote ? `: ${r.ackNote}` : ''}</p>
      ) : !canAck ? (
        <p className="mb-4 rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700" role="status">Not acknowledged yet. Someone with inventory edit or approval rights acknowledges it.</p>
      ) : null}

      <StatRow count={4}>
        <StatTile label="On hand now" value={`${count(r.progress.qtyOnHand)} packs`} hint={`${count(r.progress.qtyAtRecall)} when recalled`} alert={r.progress.qtyOnHand > 0} />
        <StatTile label="Returned" value={`${count(r.progress.qtyReturned)} packs`} hint="on dispatched supplier returns" />
        <StatTile label="Free to return" value={`${count(returnable)} packs`} hint="on hand, not reserved" />
        <StatTile label="Orders to re-pick" value={count(repick.length)} alert={repick.length > 0} hint={`${count(r.orders.length)} flagged at the recall`} />
      </StatRow>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Recalled batches here" description="They stay recalled: never sold, reserved, packed or delivered." flush>
          <SimpleTable
            rows={r.batches}
            rowKey={(b) => b.batchId}
            caption="Recalled batches"
            emptyTitle="No stock of these batches here"
            columns={[
              { key: 'batch', header: 'Batch', cell: (b) => <span className="inline-flex flex-wrap items-center gap-1.5"><span className="tnum font-medium text-ink-800">{b.batchNo}</span>{b.status === 'recalled' ? <StatusBadge label="Recalled" tone="danger" /> : null}</span> },
              { key: 'expiry', header: 'Expiry', hideBelow: 'sm', cell: (b) => <ExpiryChip expiry={b.expiryDate} /> },
              { key: 'atRecall', header: 'At recall', align: 'right', hideBelow: 'md', cell: (b) => count(b.qtyAtRecall) },
              { key: 'onHand', header: 'On hand', align: 'right', cell: (b) => <span>{count(b.qtyOnHand)}{b.qtyReserved ? <span className="block text-micro text-caution-700">{count(b.qtyReserved)} reserved</span> : null}</span> },
              { key: 'returnable', header: 'Free', align: 'right', cell: (b) => count(b.returnable) },
              { key: 'returned', header: 'Returned', align: 'right', hideBelow: 'md', cell: (b) => count(b.qtyReturned) },
            ]}
          />
          <div className="border-t border-ink-50 px-4 py-2 text-caption">
            <Link href={href(`/inventory/${encodeURIComponent(r.medicine.code)}`)} className="font-medium text-brand-700 hover:underline">Open {r.medicine.name} in Inventory</Link>
          </div>
        </Panel>
        <Panel title="Orders affected" description="Open orders that had these batches reserved. Moved: the reservation went to other stock (check the pick). Short: re-pick with other batches when packing, or cancel." flush>
          <SimpleTable
            rows={r.orders}
            rowKey={(o) => o.code}
            href={(o) => href(`/orders/${encodeURIComponent(o.code)}`)}
            caption="Orders affected by the recall"
            emptyTitle="No orders affected"
            emptyBody="No open order had these batches reserved."
            columns={[
              { key: 'code', header: 'Order', cell: (o) => <span className="tnum whitespace-nowrap">{o.code}</span> },
              { key: 'status', header: 'Status', hideBelow: 'sm', cell: (o) => <span className="text-body-sm">{statusLabel(o.status)}</span> },
              { key: 'outcome', header: 'At the recall', cell: (o) => <StatusBadge label={OUTCOME[o.outcome]?.label ?? o.outcome} tone={OUTCOME[o.outcome]?.tone ?? 'neutral'} /> },
              { key: 'qty', header: 'Packs', align: 'right', hideBelow: 'md', cell: (o) => <span>{count(o.qty)}{o.movedQty ? <span className="block text-micro text-ink-400">{count(o.movedQty)} moved</span> : null}</span> },
              { key: 'repick', header: 'Re-pick', cell: (o) => (o.needsRepick ? <span className="text-caption font-medium text-critical-700">{o.stillOnRecalledBatch ? `${count(o.stillOnRecalledBatch)} on the recalled batch` : 'Check the pick'}</span> : <span className="text-caption text-ink-400">Done</span>) },
            ]}
          />
        </Panel>
      </div>
      <Panel title="Recall" className="mt-4">
        <KV
          items={[
            ['Medicine', r.medicine.name],
            ['Batch numbers', r.batchNumbers.join(', ')],
            ['Severity', r.severityLabel || SEVERITY_SHORT[r.severity]],
            ['Reference', r.reference ?? '—'],
            ['Issued by', r.issuedHere ? 'Your store' : 'KDC+'],
            ['Issued', dateTime(r.createdAt)],
            ['Status', r.status === 'closed' ? `Closed ${dateTime(r.closedAt)}${r.closeNote ? `: ${r.closeNote}` : ''}` : 'Active'],
          ]}
        />
      </Panel>
    </>
  )
}
