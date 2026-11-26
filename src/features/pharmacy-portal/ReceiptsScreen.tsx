'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { Eye, PackagePlus } from 'lucide-react'
import { DataTable, type Column } from '@/components/data/data-table'
import { PageHeader, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { count, date, dateTime, rupee } from '@/lib/format'
import type { ListParams } from '@/types'
import type { Receipt } from '@/services/portal/inventory'
import { CountTabs, TotalsBar, useListUrl, useUrlSync } from '../kdc-store/ui'
import { useStoreCaps, useStoreScope } from './store-scope'

export type ReceiptTab = '' | 'draft' | 'posted' | 'cancelled'
const TABS: { key: ReceiptTab; label: string; tone?: 'warn' }[] = [{ key: '', label: 'All' }, { key: 'draft', label: 'Drafts', tone: 'warn' }, { key: 'posted', label: 'Posted' }, { key: 'cancelled', label: 'Cancelled' }]

export const RECEIPT_TONE = { draft: 'neutral', posted: 'success', cancelled: 'neutral' } as const

const headColumns: Column<Receipt>[] = [
  { key: 'code', header: 'Receipt', cell: (r) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{r.code}</span>, csv: (r) => r.code },
  { key: 'supplier', header: 'Supplier', cell: (r) => <div className="min-w-0 max-w-[260px]" title={r.supplierName}><div className="truncate text-ink-800">{r.supplierName}</div><div className="tnum truncate text-caption text-ink-400">Invoice {r.supplierInvoiceNo} · {date(r.supplierInvoiceDate)}</div></div>, csv: (r) => r.supplierName },
  { key: 'invoice', header: 'Invoice no.', csvOnly: true, cell: () => null, csv: (r) => r.supplierInvoiceNo },
  { key: 'invoiceDate', header: 'Invoice date', csvOnly: true, cell: () => null, csv: (r) => r.supplierInvoiceDate ?? '' },
  { key: 'lines', header: 'Lines', align: 'right', hideBelow: 'lg', cell: (r) => count(r.lineCount), csv: (r) => r.lineCount },
]

/** Purchase money: inventory.costs (the server leaves it out otherwise). */
const moneyColumns: Column<Receipt>[] = [
  { key: 'taxable', header: 'Taxable', align: 'right', hideBelow: '2xl', cell: (r) => (r.totals ? rupee(r.totals.taxable) : '—'), csv: (r) => r.totals?.taxable ?? '' },
  { key: 'gst', header: 'GST', align: 'right', hideBelow: '2xl', cell: (r) => (r.totals ? rupee(r.totals.gst) : '—'), csv: (r) => r.totals?.gst ?? '' },
  { key: 'total', header: 'Total', align: 'right', cell: (r) => (r.totals ? rupee(r.totals.total) : '—'), csv: (r) => r.totals?.total ?? '' },
]

/** The purchase order a receipt was made from (KDC+ Store; partners with purchasing.view). */
const poColumns: Column<Receipt>[] = [{ key: 'po', header: 'Purchase order', hideBelow: 'lg', cell: (r) => (r.purchaseOrderCode ? <span className="tnum whitespace-nowrap">{r.purchaseOrderCode}</span> : '—'), csv: (r) => r.purchaseOrderCode ?? '' }]

const tailColumns: Column<Receipt>[] = [
  { key: 'when', header: 'Posted / created', hideBelow: 'md', cell: (r) => <span className="tnum whitespace-nowrap">{dateTime(r.postedAt ?? r.createdAt)}</span>, csv: (r) => r.postedAt ?? r.createdAt ?? '' },
  { key: 'status', header: 'Status', cell: (r) => <StatusBadge label={r.status === 'posted' ? 'Posted' : r.status === 'draft' ? 'Draft' : 'Cancelled'} tone={RECEIPT_TONE[r.status]} />, csv: (r) => r.status },
]

export function PharmacyReceiptsScreen({ initialStatus = '', initialSearch, initialPage }: { initialStatus?: ReceiptTab; initialSearch?: string; initialPage?: number }) {
  const router = useRouter()
  const { inv, href, kind } = useStoreScope()
  const caps = useStoreCaps()
  const sync = useUrlSync()
  const onQueryChange = useListUrl([])
  const [status, setStatusState] = useState<ReceiptTab>(initialStatus)
  const [summary, setSummary] = useState<{ counts: Record<string, number> | null; totals: Record<string, number> | null } | null>(null)
  const columns = [...headColumns, ...(caps.poView ? poColumns : []), ...(caps.costs ? moneyColumns : []), ...tailColumns]
  const open = (r: Receipt) => router.push(href(`/receipts/${encodeURIComponent(r.code)}`))
  const setStatus = (t: ReceiptTab) => {
    setStatusState(t)
    sync({ status: t || null, page: null })
  }
  const fetcher = useCallback(
    async (p: ListParams) => {
      const page = await inv.listReceipts(p)
      if (page.counts) setSummary({ counts: page.counts, totals: page.totals })
      return page
    },
    [inv],
  )
  const t = summary?.totals
  return (
    <>
      <PageHeader title="Receive stock" description="Goods received against supplier invoices. A draft adds nothing to stock until it is posted." actions={caps.receive ? <Button asChild><Link href={href('/receipts/new')}><PackagePlus />New receipt</Link></Button> : undefined} />
      <CountTabs<ReceiptTab> label="Receipt status" value={status} onChange={setStatus} tabs={TABS.map((x) => ({ ...x, count: summary?.counts ? (x.key ? (summary.counts[x.key] ?? 0) : (summary.counts.all ?? 0)) : null }))} />
      <DataTable
        key={status}
        fetcher={fetcher}
        columns={columns}
        rowKey={(r) => r.code}
        fixedFilters={status ? { status } : undefined}
        initialSearch={initialSearch}
        initialPage={status === initialStatus ? initialPage : undefined}
        onQueryChange={onQueryChange}
        prefsKey={`${kind}-receipts`}
        searchPlaceholder="Search receipt, supplier, invoice"
        onRowClick={open}
        actions={(r) => [{ label: r.status === 'draft' && caps.receive ? 'Open draft' : 'View', icon: Eye, onSelect: () => open(r) }]}
        exportName={`kdc-stock-receipts${status ? `-${status}` : ''}`}
        emptyTitle={status === 'draft' ? 'No drafts waiting' : 'No receipts yet'}
        emptyBody={status === 'draft' ? 'Every receipt has been posted or cancelled.' : 'Create a receipt when stock arrives from a supplier.'}
      />
      {t ? (
        <TotalsBar
          label={`${status === 'draft' ? 'Drafts' : status === 'cancelled' ? 'Cancelled' : 'Posted'}: ${count(summary?.counts?.[status || 'posted'] ?? 0)}`}
          items={[{ label: 'Taxable', value: rupee(t.taxable ?? 0) }, { label: 'GST', value: rupee(t.gst ?? 0) }, { label: 'Total', value: rupee(t.total ?? 0), strong: true }]}
        />
      ) : null}
    </>
  )
}
