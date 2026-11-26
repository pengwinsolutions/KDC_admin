'use client'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { ClipboardCheck, Eye } from 'lucide-react'
import { DataTable, type Column, type RowAction } from '@/components/data/data-table'
import { PageHeader, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { count, dateTime, rupee } from '@/lib/format'
import { COUNT_SCOPE_LABEL, COUNT_STATUS_LABEL, COUNT_TONE, type CountStatus, type StockCountSummary } from '@/services/portal/stock-control'
import type { ListParams } from '@/types'
import { Progress } from '../../kdc-store/progress'
import { CountTabs, useListUrl, useUrlSync } from '../../kdc-store/ui'
import { useStoreCaps, useStoreScope } from '../store-scope'
import { StartCountDialog } from './StartCountDialog'

export type CountTab = CountStatus | 'all'
const TABS: CountTab[] = ['all', 'counting', 'submitted', 'approved', 'cancelled']

export const scopeText = (c: StockCountSummary) =>
  c.scope === 'rack' ? `Rack ${c.scopeFilter.rack ?? ''}`.trim() : c.scope === 'medicines' ? (c.note?.startsWith('Category: ') ? c.note.split(' · ')[0] : `${count(c.scopeFilter.medicineCount ?? 0)} medicine${c.scopeFilter.medicineCount === 1 ? '' : 's'}`) : COUNT_SCOPE_LABEL[c.scope]

/** Stock counts (cycle counts and stock takes): start, count blind, submit, approve the differences. */
export function StockCountsScreen({ initialStatus, initialPage, initialSearch }: { initialStatus?: CountTab; initialPage?: number; initialSearch?: string }) {
  const router = useRouter()
  const { href, stock } = useStoreScope()
  const caps = useStoreCaps()
  const sync = useUrlSync()
  const onQueryChange = useListUrl([])
  const [status, setStatusState] = useState<CountTab>(initialStatus ?? 'all')
  const [counts, setCounts] = useState<Record<string, number> | null>(null)
  const [starting, setStarting] = useState(false)
  const open = useCallback((c: StockCountSummary) => router.push(href(`/stock-counts/${encodeURIComponent(c.code)}`)), [router, href])
  const setStatus = (s: CountTab) => {
    setStatusState(s)
    sync({ status: s === 'all' ? null : s, page: null })
  }
  const fetcher = useCallback(async (p: ListParams) => {
    const page = await stock.listStockCounts(p)
    if (page.counts) setCounts(page.counts)
    return page
  }, [stock])

  const columns: Column<StockCountSummary>[] = [
    { key: 'code', header: 'Count', cell: (c) => <div className="whitespace-nowrap"><div className="tnum font-medium text-ink-800">{c.code}</div><div className="text-caption text-ink-400">{scopeText(c)}</div></div>, csv: (c) => c.code },
    { key: 'scope', header: 'Scope', csvOnly: true, cell: () => null, csv: (c) => scopeText(c) },
    {
      key: 'progress',
      header: 'Counted',
      cell: (c) => (
        <div className="w-32">
          <div className="tnum text-caption text-ink-500">{count(c.countedLines)} / {count(c.lineCount)} batches</div>
          <Progress value={c.countedLines} max={c.lineCount} label={`${c.code}: ${c.countedLines} of ${c.lineCount} counted`} />
        </div>
      ),
      csv: (c) => `${c.countedLines}/${c.lineCount}`,
    },
    {
      key: 'variance',
      header: 'Differences',
      hideBelow: 'md',
      cell: (c) =>
        c.result ? (
          <span className="tnum text-body-sm">
            <span className="text-vital-700">+{count(c.result.packsIn)}</span> / <span className="text-critical-700">−{count(c.result.packsOut)}</span>
            {c.result.varianceValue !== null ? <span className="block text-caption text-ink-400">{c.result.varianceValue < 0 ? '−' : '+'}{rupee(Math.abs(c.result.varianceValue))} at cost</span> : null}
          </span>
        ) : c.varianceLines === null ? (
          <span className="text-caption text-ink-400">Blind count</span>
        ) : (
          <span className={c.varianceLines ? 'tnum font-medium text-caution-700' : 'tnum text-ink-500'}>{count(c.varianceLines)} line{c.varianceLines === 1 ? '' : 's'}</span>
        ),
      csv: (c) => (c.result ? `+${c.result.packsIn}/-${c.result.packsOut}` : (c.varianceLines ?? '')),
    },
    { key: 'createdBy', header: 'Started', hideBelow: 'lg', cell: (c) => <div className="whitespace-nowrap text-body-sm"><div className="tnum">{dateTime(c.createdAt)}</div><div className="text-caption text-ink-400">{c.createdBy ?? '—'}</div></div>, csv: (c) => c.createdAt ?? '' },
    { key: 'done', header: 'Submitted / approved', hideBelow: 'xl', cell: (c) => <span className="tnum whitespace-nowrap text-body-sm">{c.approvedAt ? dateTime(c.approvedAt) : c.submittedAt ? dateTime(c.submittedAt) : '—'}</span>, csv: (c) => c.approvedAt ?? c.submittedAt ?? '' },
    { key: 'status', header: 'Status', cell: (c) => <StatusBadge label={COUNT_STATUS_LABEL[c.status] ?? c.status} tone={COUNT_TONE[c.status] ?? 'neutral'} />, csv: (c) => c.status },
  ]
  const rowActions = (c: StockCountSummary): RowAction[] => [{ label: c.status === 'counting' && caps.countEdit ? 'Count' : c.status === 'submitted' && caps.countApprove ? 'Review' : 'Open', icon: Eye, onSelect: () => open(c) }]

  return (
    <>
      <PageHeader title="Stock counts" description="Count what is on the shelf, batch by batch. Counting is blind; an approver reviews the differences and posts them as stock count corrections." actions={caps.countEdit ? <Button onClick={() => setStarting(true)}><ClipboardCheck />Start count</Button> : undefined} />
      <StartCountDialog open={starting} onClose={() => setStarting(false)} />
      <CountTabs<CountTab> label="Count status" value={status} onChange={setStatus} tabs={TABS.map((t) => ({ key: t, label: t === 'all' ? 'All' : COUNT_STATUS_LABEL[t], count: counts ? (counts[t] ?? 0) : null, tone: t === 'submitted' && counts?.submitted && caps.countApprove ? 'warn' : undefined }))} />
      <DataTable
        key={status}
        fetcher={fetcher}
        columns={columns}
        rowKey={(c) => c.code}
        fixedFilters={status !== 'all' ? { status } : undefined}
        initialSearch={initialSearch}
        initialPage={status === (initialStatus ?? 'all') ? initialPage : undefined}
        onQueryChange={onQueryChange}
        searchPlaceholder="Search count or note"
        onRowClick={open}
        actions={rowActions}
        exportName={`pharmacy-stock-counts${status !== 'all' ? `-${status}` : ''}`}
        emptyTitle={status === 'all' ? 'No stock counts yet' : `No ${(status === 'submitted' ? 'counts awaiting approval' : `${COUNT_STATUS_LABEL[status].toLowerCase()} counts`)}`}
        emptyBody={caps.countEdit ? 'Start a count for a rack, a category, a few medicines or the whole store.' : 'Stock counts appear here.'}
      />
    </>
  )
}
