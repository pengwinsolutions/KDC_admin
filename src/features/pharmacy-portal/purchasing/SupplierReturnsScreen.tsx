'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { Ban, BadgeCheck, CalendarX2, Download, Eye, PackageMinus, Pencil, Plus, Truck, XCircle } from 'lucide-react'
import { DataTable, type Column, type RowAction } from '@/components/data/data-table'
import { PageHeader, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { count, date, rupee } from '@/lib/format'
import { RETURN_REASON_LABEL, RETURN_REASONS, RETURN_STATUS_LABEL, RETURN_TONE, type ReturnStatus, type SupplierReturnSummary } from '@/services/portal/stock-control'
import type { ListParams } from '@/types'
import { CountTabs, useListUrl, useUrlSync } from '../../kdc-store/ui'
import { useStoreCaps, useStoreScope } from '../store-scope'
import { exportSupplierReturns } from './exports'
import { returnAbilities, returnActions } from './return-actions'

export type ReturnTab = ReturnStatus | 'all'
const TABS: ReturnTab[] = ['all', 'draft', 'dispatched', 'credited', 'closed', 'cancelled']
const TAB_LABEL = (t: ReturnTab) => (t === 'all' ? 'All' : RETURN_STATUS_LABEL[t])

/** Supplier returns (debit notes): stock going back to suppliers, and the credit that comes for it. */
export function SupplierReturnsScreen({ initialStatus, initialSearch, initialPage, initialSupplier }: { initialStatus?: ReturnTab; initialSearch?: string; initialPage?: number; initialSupplier?: string }) {
  const router = useRouter()
  const { href, purchasing, stock } = useStoreScope()
  const caps = useStoreCaps()
  const sync = useUrlSync()
  const onQueryChange = useListUrl(['supplier', 'reason'])
  const [status, setStatusState] = useState<ReturnTab>(initialStatus ?? 'all')
  const [counts, setCounts] = useState<Record<string, number> | null>(null)
  const [signal, reload] = useReloader()
  const allSuppliers = useCallback(() => purchasing.listSuppliers({ page: 1, pageSize: 500 }), [purchasing])
  const suppliers = useResource(allSuppliers)
  const open = useCallback((r: SupplierReturnSummary) => router.push(href(`/supplier-returns/${encodeURIComponent(r.code)}`)), [router, href])
  const actions = returnActions(stock, () => reload())
  const money = caps.poMoney

  const setStatus = (s: ReturnTab) => {
    setStatusState(s)
    sync({ status: s === 'all' ? null : s, page: null })
  }
  const fetcher = useCallback(async (p: ListParams) => {
    const page = await stock.listSupplierReturns(p)
    if (page.counts) setCounts(page.counts)
    return page
  }, [stock])

  const columns: Column<SupplierReturnSummary>[] = [
    {
      key: 'code',
      header: 'Return',
      cell: (r) => (
        <div className="whitespace-nowrap">
          <div className="tnum font-medium text-ink-800">{r.code}</div>
          <div className="tnum text-caption text-ink-400">{r.debitNoteNo ?? 'No debit note yet'}</div>
        </div>
      ),
      csv: (r) => r.code,
    },
    { key: 'debitNote', header: 'Debit note', csvOnly: true, cell: () => null, csv: (r) => r.debitNoteNo ?? '' },
    { key: 'supplier', header: 'Supplier', className: 'min-w-[160px]', cell: (r) => <span className="line-clamp-2 leading-snug text-ink-800">{r.supplier?.name ?? '—'}</span>, csv: (r) => r.supplier?.name ?? '' },
    {
      key: 'reasons',
      header: 'Reason',
      hideBelow: 'md',
      cell: (r) => (
        <div className="flex flex-wrap gap-1">
          {r.reasons.map((x) => <StatusBadge key={x} label={RETURN_REASON_LABEL[x] ?? x} tone={x === 'recall' ? 'danger' : x === 'expired' ? 'pending' : 'neutral'} />)}
          {r.recallCode ? <span className="tnum text-caption text-critical-700">{r.recallCode}</span> : null}
        </div>
      ),
      csv: (r) => r.reasons.join(' '),
    },
    { key: 'packs', header: 'Packs', align: 'right', hideBelow: 'md', cell: (r) => <span className="tnum">{count(r.packs)} <span className="text-caption text-ink-400">· {count(r.lineCount)} line{r.lineCount === 1 ? '' : 's'}</span></span>, csv: (r) => r.packs },
    ...(money
      ? [
          { key: 'total', header: 'Value at cost', align: 'right' as const, sortable: true, cell: (r: SupplierReturnSummary) => (r.totals ? <span className={r.status === 'cancelled' ? 'text-ink-400 line-through' : undefined}>{rupee(r.totals.total)}</span> : '—'), csv: (r: SupplierReturnSummary) => r.totals?.total ?? '' },
          { key: 'credited', header: 'Credited', align: 'right' as const, hideBelow: 'lg' as const, cell: (r: SupplierReturnSummary) => (r.creditedAmount !== null ? <span className="font-medium text-vital-700">{rupee(r.creditedAmount)}</span> : <span className="text-ink-300">—</span>), csv: (r: SupplierReturnSummary) => r.creditedAmount ?? '' },
        ]
      : []),
    { key: 'dispatchedAt', header: 'Dispatched', sortable: true, hideBelow: 'lg', cell: (r) => <span className="tnum whitespace-nowrap">{r.dispatchedAt ? date(r.dispatchedAt) : <span className="text-ink-400">Not yet</span>}</span>, csv: (r) => r.dispatchedAt ?? '' },
    { key: 'createdAt', header: 'Created', sortable: true, hideBelow: 'xl', cell: (r) => <span className="tnum whitespace-nowrap">{date(r.createdAt)}</span>, csv: (r) => r.createdAt ?? '' },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge label={RETURN_STATUS_LABEL[r.status] ?? r.status} tone={RETURN_TONE[r.status] ?? 'neutral'} />, csv: (r) => r.status },
  ]

  const rowActions = (r: SupplierReturnSummary): RowAction[] => {
    const can = returnAbilities(r, caps)
    return [
      { label: 'Open', icon: Eye, onSelect: () => open(r) },
      ...(can.edit ? [{ label: 'Edit draft', icon: Pencil, onSelect: () => router.push(href(`/supplier-returns/${encodeURIComponent(r.code)}/edit`)) }] : []),
      ...(can.dispatch ? [{ label: 'Dispatch', icon: Truck, onSelect: () => actions.dispatch(r) }] : []),
      ...(can.credit ? [{ label: 'Mark credited', icon: BadgeCheck, onSelect: () => actions.credit(r) }] : []),
      ...(can.pdf ? [{ label: r.status === 'draft' ? 'Debit note (draft)' : 'Debit note PDF', icon: Download, onSelect: () => void actions.pdf(r) }] : []),
      ...(can.close ? [{ label: 'Close without credit', icon: XCircle, destructive: true, onSelect: () => actions.close(r) }] : []),
      ...(can.cancel ? [{ label: 'Cancel draft', icon: Ban, destructive: true, onSelect: () => actions.cancel(r) }] : []),
    ]
  }

  const supplierOptions = suppliers.data?.rows.map((s) => ({ value: s.code, label: s.status === 'active' ? s.name : `${s.name} (inactive)` })) ?? (initialSupplier ? [{ value: initialSupplier, label: initialSupplier }] : [])

  return (
    <>
      <PageHeader
        title="Supplier returns"
        description="Stock sent back to suppliers (expired, near expiry, damaged, recalled, wrong item) with its debit note, and the credit received for it. Stock leaves only when a return is dispatched."
        actions={
          caps.poEdit ? (
            <>
              <Button variant="secondary" asChild><Link href={href('/reports/expiry')}><CalendarX2 />From expiry report</Link></Button>
              <Button asChild><Link href={href('/supplier-returns/new')}><Plus />New return</Link></Button>
            </>
          ) : undefined
        }
      />
      <CountTabs<ReturnTab> label="Return status" value={status} onChange={setStatus} tabs={TABS.map((t) => ({ key: t, label: TAB_LABEL(t), count: counts ? (counts[t] ?? 0) : null, tone: t === 'dispatched' && counts?.dispatched ? 'warn' : t === 'draft' && counts?.draft ? 'warn' : undefined }))} />
      <DataTable
        key={status}
        fetcher={fetcher}
        columns={columns}
        rowKey={(r) => r.code}
        filters={[
          { key: 'supplier', label: 'Suppliers', options: supplierOptions },
          { key: 'reason', label: 'Reasons', options: RETURN_REASONS.map((x) => ({ value: x, label: RETURN_REASON_LABEL[x] })) },
          { key: 'from', label: 'Created from', type: 'date', options: [], advanced: true },
          { key: 'to', label: 'Created to', type: 'date', options: [], advanced: true },
        ]}
        initialFilters={initialSupplier ? { supplier: initialSupplier } : undefined}
        fixedFilters={status !== 'all' ? { status } : undefined}
        initialSearch={initialSearch}
        initialPage={status === (initialStatus ?? 'all') ? initialPage : undefined}
        onQueryChange={onQueryChange}
        prefsKey="portal-supplier-returns"
        searchPlaceholder="Search return, debit / credit note, supplier"
        onRowClick={open}
        actions={rowActions}
        reloadSignal={signal}
        defaultSort={{ key: 'createdAt', dir: 'desc' }}
        exportName={caps.exportCsv ? `pharmacy-supplier-returns${status !== 'all' ? `-${status}` : ''}` : undefined}
        onExport={caps.poExport ? exportSupplierReturns : undefined}
        exportLabel={caps.poExport ? 'Export lines (CSV)' : undefined}
        emptyTitle={status === 'all' ? 'No supplier returns yet' : `No ${TAB_LABEL(status).toLowerCase()} returns`}
        emptyBody={caps.poEdit ? 'Start one here, or select expired and near-expiry batches in the Expiry report and choose Return to supplier.' : 'Returns to suppliers appear here.'}
      />
      {status === 'dispatched' && counts?.dispatched ? (
        <p className="mt-3 inline-flex items-center gap-1.5 text-caption text-ink-500"><PackageMinus className="size-3.5" aria-hidden />Dispatched returns wait for the supplier’s credit note. Record it with Mark credited, or close the return if no credit is coming.</p>
      ) : null}
    </>
  )
}
