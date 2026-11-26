'use client'
import Link from 'next/link'
import { useCallback, useState } from 'react'
import { ArrowLeft, CheckCircle2, Clock, Lock } from 'lucide-react'
import { ErrorState, KV, PageHeader, Panel, StatusBadge } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { count, date, dateTime, humanize } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { closeRecall, getRecall, OUTCOME_LABEL, type RecallBatch, type RecallDetail, type RecallOrder, type RecallPharmacy } from '@/services/recalls.service'
import { can } from '@/store/session.store'
import { openForm } from '@/store/overlay.store'
import { Kpi, KpiStrip } from '../kdc-store/ui'
import { RECALLS_ROOT } from './RecallsScreen'
import { BatchChips, RecallStatusBadge, SeverityBadge } from './ui'

const short = (p: RecallPharmacy) => p.orders.filter((o) => o.needsRepick && o.stillOnRecalledBatch > 0).length
const held = (p: RecallPharmacy) => p.batches.reduce((t, b) => t + b.qtyOnHand, 0)

/** Where an order stands after the recall: re-pick needed (still on the recalled batch), moved, or settled. */
function OrderOutcome({ o }: { o: RecallOrder }) {
  if (o.needsRepick && o.stillOnRecalledBatch > 0) return <StatusBadge label={`Re-pick ${o.stillOnRecalledBatch}`} tone="danger" />
  if (o.outcome === 'in_transit') return <StatusBadge label={OUTCOME_LABEL.in_transit} tone="pending" />
  if (o.needsRepick) return <StatusBadge label="Moved · check pick" tone="info" />
  return <StatusBadge label={o.outcome === 'moved' ? 'Moved' : 'Settled'} tone="success" />
}

function PharmacyPanel({ p }: { p: RecallPharmacy }) {
  const s = short(p)
  return (
    <Panel
      flush
      title={
        <span className="flex flex-wrap items-center gap-2">
          {p.pharmacy.kind === 'house' ? <Link href="/pharmacy/store" className="hover:underline">{p.pharmacy.name}</Link> : <Link href={`/pharmacy/partners/${encodeURIComponent(p.pharmacy.code)}`} className="hover:underline">{p.pharmacy.name}</Link>}
          {p.pharmacy.kind === 'house' ? <StatusBadge label="KDC+ Store" tone="info" /> : null}
        </span>
      }
      actions={p.acknowledged ? <StatusBadge label="Acknowledged" tone="success" /> : <StatusBadge label="Not acknowledged" tone="pending" />}
    >
      <div className="grid gap-x-6 gap-y-1 border-b border-ink-50 px-4 py-3 text-body-sm sm:grid-cols-3">
        <div><span className="text-ink-400">Code </span><span className="tnum">{p.pharmacy.code}</span></div>
        <div>{p.acknowledged ? <><span className="text-ink-400">By </span>{p.acknowledgedBy ?? '—'}<span className="text-ink-400"> · {dateTime(p.acknowledgedAt)}</span></> : <span className="text-caution-700">Waiting for the pharmacy</span>}</div>
        <div className="tnum"><span className="text-ink-400">Held now </span>{count(held(p))}<span className="text-ink-400"> packs{s ? ' · ' : ''}</span>{s ? <span className="font-medium text-critical-700">{s} order{s === 1 ? '' : 's'} short</span> : null}</div>
        {p.ackNote ? <div className="text-ink-600 sm:col-span-3">“{p.ackNote}”</div> : null}
      </div>
      <SimpleTable<RecallBatch>
        rows={p.batches}
        rowKey={(b) => String(b.batchId)}
        caption={`Recalled batches at ${p.pharmacy.name}`}
        emptyTitle="No batches"
        columns={[
          { key: 'batch', header: 'Batch', cell: (b) => <span className="tnum font-medium">{b.batchNo}</span> },
          { key: 'expiry', header: 'Expiry', hideBelow: 'sm', cell: (b) => <span className="tnum whitespace-nowrap">{date(b.expiryDate)}</span> },
          { key: 'at', header: 'At recall', align: 'right', cell: (b) => <span className="tnum" title={`${b.reservedAtRecall} reserved for orders then`}>{count(b.qtyAtRecall)}</span> },
          { key: 'now', header: 'On hand', align: 'right', cell: (b) => <span className={cn('tnum', b.qtyOnHand ? 'font-medium text-ink-800' : 'text-ink-400')}>{count(b.qtyOnHand)}</span> },
          { key: 'reserved', header: 'Reserved', align: 'right', hideBelow: 'md', cell: (b) => (b.qtyReserved ? <span className="tnum font-medium text-critical-700">{count(b.qtyReserved)}</span> : <span className="text-ink-300">0</span>) },
          { key: 'returned', header: 'Returned', align: 'right', hideBelow: 'md', cell: (b) => (b.qtyReturned ? <span className="tnum text-vital-700">{count(b.qtyReturned)}</span> : <span className="text-ink-300">0</span>) },
          { key: 'status', header: 'Status', hideBelow: 'lg', cell: (b) => <StatusBadge label={humanize(b.status)} tone={b.status === 'recalled' ? 'danger' : 'neutral'} /> },
        ]}
      />
      {p.orders.length ? (
        <div className="border-t border-ink-50">
          <div className="px-4 pt-3 text-caption font-semibold tracking-wide text-ink-500 uppercase">Orders flagged for re-pick</div>
          <SimpleTable<RecallOrder>
            rows={p.orders}
            rowKey={(o) => `${o.code}:${o.qty}:${o.outcome}`}
            caption={`Orders at ${p.pharmacy.name} that used the recalled batches`}
            href={(o) => (p.pharmacy.kind === 'house' ? `/pharmacy/store/orders/${encodeURIComponent(o.code)}` : `/pharmacy/partners/${encodeURIComponent(p.pharmacy.code)}`)}
            columns={[
              { key: 'code', header: 'Order', cell: (o) => <span className="tnum whitespace-nowrap">{o.code}</span> },
              { key: 'status', header: 'Status now', hideBelow: 'sm', cell: (o) => <span className="whitespace-nowrap">{humanize(o.status)}<span className="text-ink-400">{o.status !== o.statusAtRecall ? ` (was ${humanize(o.statusAtRecall)})` : ''}</span></span> },
              { key: 'qty', header: 'Packs', align: 'right', cell: (o) => <span className="tnum" title={`${o.movedQty} moved to other stock at recall`}>{count(o.qty)}</span> },
              { key: 'outcome', header: 'Outcome', cell: (o) => <OrderOutcome o={o} /> },
            ]}
          />
        </div>
      ) : null}
    </Panel>
  )
}

/** One recall: what it covers, and progress per pharmacy (acknowledgement, stock still held, orders to re-pick). */
export function RecallScreen({ code }: { code: string }) {
  const fetcher = useCallback(() => getRecall(code), [code])
  const res = useResource(fetcher, code)
  const [closed, setClosed] = useState<RecallDetail | null>(null)
  const r = closed ?? res.data
  const approve = can('pharmacy.approve')

  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!r) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-60 w-full" />
      </div>
    )
  }
  const g = r.progress
  const shortOrders = r.pharmacies.reduce((t, p) => t + short(p), 0)
  const pending = r.pharmacies.filter((p) => !p.acknowledged)
  const close = () =>
    openForm<{ note: string }>({
      title: `Close recall ${r.code}?`,
      description: `The recalled batches stay recalled and their numbers can never be received again; closing only marks the recall as dealt with.${pending.length ? ` ${pending.length} pharmac${pending.length === 1 ? 'y has' : 'ies have'} not acknowledged it.` : ''}${shortOrders ? ` ${shortOrders} order${shortOrders === 1 ? ' is' : 's are'} still short.` : ''}`,
      fields: [{ name: 'note', label: 'Closing note', type: 'textarea', full: true, placeholder: 'e.g. All stock returned to the manufacturer', validate: (v) => (String(v).length > 255 ? 'At most 255 characters.' : undefined) }],
      submitLabel: 'Close recall',
      onSubmit: async (v) => {
        setClosed(await act(() => closeRecall(r.code, v.note || undefined), `Recall ${r.code} closed`))
        res.reload()
      },
    })

  return (
    <>
      <Link href={RECALLS_ROOT} className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
        <ArrowLeft className="size-3.5" />
        Recalls
      </Link>
      <PageHeader
        title={r.medicine.name}
        description={`${r.code} · issued ${dateTime(r.createdAt)}${r.createdBy ? ` by ${r.createdBy}` : ''}`}
        actions={
          <>
            <SeverityBadge severity={r.severity} label={r.severityLabel} />
            <RecallStatusBadge status={r.status} />
            {approve && r.status === 'active' ? <Button variant="secondary" onClick={close}><Lock />Close recall</Button> : null}
          </>
        }
      />
      <KpiStrip cols={4} className="mb-4">
        <Kpi label="Acknowledged" icon={g.pharmacies && g.acknowledged === g.pharmacies ? CheckCircle2 : Clock} value={<span className="tnum">{count(g.acknowledged)} / {count(g.pharmacies)}</span>} hint={g.pharmacies ? (pending.length ? `${pending.length} waiting` : 'Every pharmacy') : 'No pharmacy held these batches'} tone={pending.length ? 'warn' : 'good'} />
        <Kpi label="Packs still held" value={<span className="tnum">{count(g.qtyOnHand)}</span>} hint={`${count(g.qtyAtRecall)} at recall · ${count(g.batches)} batch${g.batches === 1 ? '' : 'es'}`} tone={g.qtyOnHand ? 'warn' : 'good'} />
        <Kpi label="Returned to suppliers" value={<span className="tnum">{count(g.qtyReturned)}</span>} hint="Packs on dispatched supplier returns" />
        <Kpi label="Orders flagged" value={<span className="tnum">{count(g.ordersFlagged)}</span>} hint={shortOrders ? `${shortOrders} still short (re-pick)` : g.ordersFlagged ? 'None short' : 'No open orders used them'} tone={shortOrders ? 'alert' : 'default'} />
      </KpiStrip>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Panel title="Recall">
          <KV
            items={[
              ['Medicine', <span key="m">{r.medicine.name} <span className="tnum text-ink-400">{r.medicine.code}</span></span>],
              ['Batches', <BatchChips key="b" batches={r.batchNumbers} max={50} />],
              ['Severity', r.severityLabel],
              ['Reason', <span key="r" className="whitespace-pre-line">{r.reason}</span>],
              ['Notice reference', r.reference ?? '—'],
              ['Issued', `${dateTime(r.createdAt)}${r.createdBy ? ` · ${r.createdBy}` : ''}`],
              ...(r.status === 'closed' ? ([['Closed', `${dateTime(r.closedAt)}${r.closedBy ? ` · ${r.closedBy}` : ''}`], ['Closing note', r.closeNote ?? '—']] as [string, React.ReactNode][]) : []),
            ]}
          />
          {r.status === 'closed' ? <p className="mt-3 rounded-lg bg-ink-25 p-3 text-caption text-ink-500">Closed. The batches stay recalled; their numbers can’t be received again at any pharmacy.</p> : null}
        </Panel>
        <div className="space-y-4">
          {r.pharmacies.length ? r.pharmacies.map((p) => <PharmacyPanel key={p.pharmacy.code} p={p} />) : <Panel><p className="text-body-sm text-ink-500">No pharmacy held these batches when the recall was issued. They can’t be received from now on.</p></Panel>}
        </div>
      </div>
    </>
  )
}
