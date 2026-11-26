'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Eye, Plus } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { count, date } from '@/lib/format'
import { listRecalls, type RecallSummary } from '@/services/recalls.service'
import { can } from '@/store/session.store'
import { useListUrl } from '../kdc-store/ui'
import { AckMeter, BatchChips, RecallStatusBadge, SeverityBadge } from './ui'

export const RECALLS_ROOT = '/pharmacy/recalls'
export const recallHref = (code: string) => `${RECALLS_ROOT}/${encodeURIComponent(code)}`

const filters: FilterDef[] = [{ key: 'status', label: 'Statuses', options: [{ value: 'active', label: 'Active' }, { value: 'closed', label: 'Closed' }] }]

/**
 * Admin → Pharmacy → Recalls: every batch recall KDC+ issued, with how far each has got
 * (pharmacies acknowledged, stock still held, orders flagged for re-pick). pharmacy.view;
 * issuing needs pharmacy.approve.
 */
export function RecallsScreen({ initialStatus = 'active', initialSearch, initialPage }: { initialStatus?: string; initialSearch?: string; initialPage?: number }) {
  const router = useRouter()
  const onQueryChange = useListUrl(['status'])
  const issue = can('pharmacy.approve')
  const open = (r: RecallSummary) => router.push(recallHref(r.code))

  const columns: Column<RecallSummary>[] = [
    { key: 'status', header: 'Status', cell: (r) => <RecallStatusBadge status={r.status} />, csv: (r) => r.status },
    {
      key: 'medicine',
      header: 'Medicine',
      className: 'min-w-[200px]',
      cell: (r) => (
        <div className="min-w-0" title={r.reason}>
          <div className="line-clamp-2 leading-snug font-medium text-ink-800">{r.medicine.name}</div>
          <div className="tnum truncate text-caption text-ink-400">{[r.code, r.reference].filter(Boolean).join(' · ')}</div>
        </div>
      ),
      csv: (r) => r.medicine.name,
    },
    { key: 'code', header: 'Recall', csvOnly: true, cell: () => null, csv: (r) => r.code },
    { key: 'batches', header: 'Batches', cell: (r) => <BatchChips batches={r.batchNumbers} />, csv: (r) => r.batchNumbers.join(' ') },
    { key: 'severity', header: 'Severity', cell: (r) => <SeverityBadge severity={r.severity} label={r.severityLabel} />, csv: (r) => r.severityLabel },
    { key: 'createdAt', header: 'Issued', hideBelow: 'md', cell: (r) => <span className="tnum whitespace-nowrap">{date(r.createdAt)}</span>, csv: (r) => r.createdAt },
    { key: 'pharmacies', header: 'Pharmacies', align: 'right', hideBelow: 'lg', cell: (r) => (r.progress.pharmacies ? count(r.progress.pharmacies) : <span className="text-ink-300" title="No pharmacy held these batches">0</span>), csv: (r) => r.progress.pharmacies },
    { key: 'ack', header: 'Acknowledged', cell: (r) => <AckMeter progress={r.progress} />, csv: (r) => `${r.progress.acknowledged}/${r.progress.pharmacies}` },
    {
      key: 'stock',
      header: 'Packs held',
      align: 'right',
      hideBelow: 'xl',
      cell: (r) => <span className="tnum" title={`${r.progress.qtyAtRecall} at recall · ${r.progress.qtyReturned} returned to suppliers`}>{count(r.progress.qtyOnHand)}<span className="text-ink-400"> / {count(r.progress.qtyAtRecall)}</span></span>,
      csv: (r) => r.progress.qtyOnHand,
    },
    { key: 'orders', header: 'Orders flagged', align: 'right', hideBelow: 'lg', cell: (r) => (r.progress.ordersFlagged ? <span className="font-medium text-caution-700">{count(r.progress.ordersFlagged)}</span> : <span className="text-ink-300">0</span>), csv: (r) => r.progress.ordersFlagged },
  ]
  const actions = (r: RecallSummary): RowAction[] => [{ label: 'Open', icon: Eye, onSelect: () => open(r) }]

  return (
    <>
      <PageHeader
        title="Batch recalls"
        description="Recalled batches can’t be sold, reserved, packed or received again at any pharmacy, the KDC+ Store included. Track each pharmacy’s acknowledgement and the orders that need re-picking."
        actions={issue ? <Button asChild><Link href={`${RECALLS_ROOT}/new`}><Plus />Issue recall</Link></Button> : undefined}
      />
      <DataTable
        fetcher={listRecalls}
        columns={columns}
        rowKey={(r) => r.code}
        filters={filters}
        initialFilters={initialStatus ? { status: initialStatus } : undefined}
        initialSearch={initialSearch}
        initialPage={initialPage}
        onQueryChange={onQueryChange}
        prefsKey="admin-recalls"
        searchPlaceholder="Search recall, medicine, batch, notice no."
        onRowClick={open}
        actions={actions}
        exportName="kdc-recalls"
        emptyTitle={initialStatus === 'closed' ? 'No closed recalls' : 'No recalls'}
        emptyBody="Issue a recall when a manufacturer or the regulator withdraws a batch."
      />
    </>
  )
}
