'use client'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import Link from 'next/link'
import { Eye, Plus, ShieldAlert } from 'lucide-react'
import { DataTable, type Column, type RowAction } from '@/components/data/data-table'
import { PageHeader, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { count, dateTime } from '@/lib/format'
import { SEVERITY_SHORT, SEVERITY_TONE, type RecallSummary } from '@/services/portal/stock-control'
import type { ListParams } from '@/types'
import { CountTabs, useListUrl, useUrlSync } from '../../kdc-store/ui'
import { useStoreCaps, useStoreScope } from '../store-scope'

export type RecallTab = 'pending' | 'active' | 'closed' | 'all'
const TABS: { key: RecallTab; label: string }[] = [
  { key: 'pending', label: 'To acknowledge' },
  { key: 'active', label: 'Active' },
  { key: 'closed', label: 'Closed' },
  { key: 'all', label: 'All' },
]
const fixedOf = (t: RecallTab): Record<string, string> | undefined => (t === 'pending' ? { pending: 'true' } : t === 'all' ? undefined : { status: t })

/** Batch recalls on this store's stock, issued by the store itself or by KDC+: what is affected here, and what to do about it. */
export function RecallsScreen({ initialTab, initialSearch, initialPage }: { initialTab?: RecallTab; initialSearch?: string; initialPage?: number }) {
  const router = useRouter()
  const { href, stock } = useStoreScope()
  const caps = useStoreCaps()
  const sync = useUrlSync()
  const onQueryChange = useListUrl([])
  const [tab, setTabState] = useState<RecallTab>(initialTab ?? 'active')
  const [pending, setPending] = useState<number | null>(null)
  const open = useCallback((r: RecallSummary) => router.push(href(`/recalls/${encodeURIComponent(r.code)}`)), [router, href])
  const setTab = (t: RecallTab) => {
    setTabState(t)
    sync({ tab: t === 'active' ? null : t, page: null })
  }
  const fetcher = useCallback(
    async (p: ListParams) => {
      const page = await stock.listRecalls(p)
      setPending(page.pending)
      return page
    },
    [stock],
  )

  const columns: Column<RecallSummary>[] = [
    {
      key: 'medicine',
      header: 'Medicine',
      className: 'min-w-[200px]',
      cell: (r) => (
        <div className="min-w-0">
          <div className="font-medium text-ink-800">{r.medicine.name || r.medicine.code}</div>
          <div className="tnum text-caption text-ink-400">{r.code}{r.reference ? ` · ${r.reference}` : ''}</div>
          <span className={r.issuedHere ? 'mt-1 inline-block rounded-chip bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold text-brand-700' : 'mt-1 inline-block rounded-chip bg-ink-50 px-1.5 py-0.5 text-[11px] font-semibold text-ink-600'}>{r.issuedHere ? 'Issued by your store' : 'Issued by KDC+'}</span>
        </div>
      ),
      csv: (r) => r.medicine.name,
    },
    { key: 'code', header: 'Recall', csvOnly: true, cell: () => null, csv: (r) => r.code },
    { key: 'batches', header: 'Batches', cell: (r) => <span className="tnum line-clamp-2 text-body-sm">{r.batchNumbers.join(', ')}</span>, csv: (r) => r.batchNumbers.join(' ') },
    { key: 'severity', header: 'Severity', cell: (r) => <span title={r.severityLabel}><StatusBadge label={SEVERITY_SHORT[r.severity] ?? r.severity} tone={SEVERITY_TONE[r.severity] ?? 'neutral'} /></span>, csv: (r) => r.severity },
    { key: 'reason', header: 'Reason', hideBelow: 'lg', className: 'max-w-[280px]', cell: (r) => <span className="line-clamp-2 text-body-sm text-ink-600" title={r.reason}>{r.reason}</span>, csv: (r) => r.reason },
    {
      key: 'here',
      header: 'Here',
      hideBelow: 'md',
      cell: (r) => (
        <div className="tnum text-caption text-ink-600">
          <div>{count(r.progress.batches)} batch{r.progress.batches === 1 ? '' : 'es'} · {count(r.progress.qtyOnHand)} on hand</div>
          <div className={r.progress.ordersFlagged ? 'font-medium text-caution-700' : 'text-ink-400'}>{count(r.progress.ordersFlagged)} order{r.progress.ordersFlagged === 1 ? '' : 's'} flagged{r.progress.qtyReturned ? ` · ${count(r.progress.qtyReturned)} returned` : ''}</div>
        </div>
      ),
      csv: (r) => r.progress.qtyOnHand,
    },
    { key: 'createdAt', header: 'Issued', hideBelow: 'xl', cell: (r) => <span className="tnum whitespace-nowrap text-body-sm">{dateTime(r.createdAt)}</span>, csv: (r) => r.createdAt ?? '' },
    {
      key: 'ack',
      header: 'Status',
      cell: (r) => (
        <div className="flex flex-col items-start gap-1">
          {r.acknowledged ? <StatusBadge label="Acknowledged" tone="success" /> : <StatusBadge label="To acknowledge" tone="danger" />}
          {r.status === 'closed' ? <StatusBadge label="Recall closed" tone="neutral" /> : null}
        </div>
      ),
      csv: (r) => `${r.status}${r.acknowledged ? ' acknowledged' : ''}`,
    },
  ]
  const actions = (r: RecallSummary): RowAction[] => [{ label: r.acknowledged ? 'Open' : 'Review and acknowledge', icon: Eye, onSelect: () => open(r) }]

  return (
    <>
      <PageHeader
        title="Recalls"
        description="Batches withdrawn from sale at your store: recalls you issue (manufacturer or CDSCO notices, damaged stock, quality complaints) and any KDC+ sends. Recalled batches can’t be sold, reserved or packed; return them to the supplier and re-pick any order flagged here."
        actions={caps.countApprove ? <Button variant="destructive" asChild><Link href={href('/recalls/new')}><Plus />New recall</Link></Button> : null}
      />
      {pending ? (
        <p className="mb-4 flex items-center gap-2 rounded-tile bg-critical-50 px-4 py-3 text-body-sm text-critical-700 ring-1 ring-critical-100" role="alert">
          <ShieldAlert className="size-4 shrink-0" aria-hidden />
          {count(pending)} recall{pending === 1 ? '' : 's'} waiting for your acknowledgement.
        </p>
      ) : null}
      <CountTabs<RecallTab> label="Recalls" value={tab} onChange={setTab} tabs={TABS.map((t) => ({ ...t, count: t.key === 'pending' ? pending : null, tone: t.key === 'pending' && pending ? 'alert' : undefined }))} />
      <DataTable
        key={tab}
        fetcher={fetcher}
        columns={columns}
        rowKey={(r) => r.code}
        fixedFilters={fixedOf(tab)}
        initialSearch={initialSearch}
        initialPage={tab === (initialTab ?? 'active') ? initialPage : undefined}
        onQueryChange={onQueryChange}
        searchPlaceholder="Search recall, medicine or batch"
        onRowClick={open}
        actions={actions}
        rowClassName={(r) => (!r.acknowledged ? 'bg-critical-50/30' : undefined)}
        exportName={`pharmacy-recalls-${tab}`}
        emptyTitle={tab === 'pending' ? 'Nothing to acknowledge' : 'No recalls'}
        emptyBody={tab === 'pending' ? 'Every recall that reached your store has been acknowledged.' : 'Recalls you issue, and any KDC+ sends for batches you hold, appear here.'}
      />
    </>
  )
}
