'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { AlarmClock, Ban, ClipboardList, ClipboardPlus, Copy, Download, Eye, FilePen, PackageCheck, Pencil, Send, Truck, XCircle } from 'lucide-react'
import { DataTable, type Column, type RowAction } from '@/components/data/data-table'
import { PageHeader, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { count, date, rupee } from '@/lib/format'
import type { ListParams } from '@/types'
import { PO_STATUS_LABEL, PO_TONE, type PoListSummary, type PoStatus, type PurchaseOrderSummary } from '@/services/portal/store'
import { useStoreCaps, useStoreScope } from '../pharmacy-portal/store-scope'
import { poAbilities, poActions } from './po-actions'
import { Progress } from './progress'
import { CountTabs, Kpi, KpiStrip, TotalsBar, useListUrl, useUrlSync } from './ui'

/** Status tabs; "Overdue" is ordered or partly received with the expected date passed. */
export type PoTab = PoStatus | 'all' | 'overdue'
const TABS: PoTab[] = ['all', 'draft', 'ordered', 'partially_received', 'overdue', 'received', 'closed', 'cancelled']
const TAB_LABEL = (t: PoTab) => (t === 'all' ? 'All' : t === 'overdue' ? 'Overdue' : PO_STATUS_LABEL[t])

/** `onExport` (Partner portal, reports.export): the server's CSV report in place of the browser export. */
export function PurchaseOrdersScreen({ initialStatus, initialSupplier, initialSearch, initialPage, initialFrom, initialTo, onExport }: { initialStatus?: PoTab; initialSupplier?: string; initialSearch?: string; initialPage?: number; initialFrom?: string; initialTo?: string; onExport?: (p: ListParams) => Promise<void> }) {
  const router = useRouter()
  const { href, kind, purchasing } = useStoreScope()
  const house = kind === 'admin'
  const caps = useStoreCaps()
  const sync = useUrlSync()
  const onQueryChange = useListUrl(['supplier'])
  const [status, setStatusState] = useState<PoTab>(initialStatus ?? 'all')
  const [from, setFromState] = useState(initialFrom ?? '')
  const [to, setToState] = useState(initialTo ?? '')
  const [summary, setSummary] = useState<PoListSummary | null>(null)
  const [signal, reload] = useReloader()
  const allSuppliers = useCallback(() => purchasing.listSuppliers({ page: 1, pageSize: 500 }), [purchasing])
  const suppliers = useResource(allSuppliers)
  const open = useCallback((p: PurchaseOrderSummary) => router.push(href(`/purchase-orders/${encodeURIComponent(p.code)}`)), [router, href])
  const actions = poActions({ go: (p) => router.push(p), done: () => reload(), href, api: purchasing })

  const setStatus = (s: PoTab) => {
    setStatusState(s)
    sync({ status: s === 'all' ? null : s, page: null })
  }
  const setFrom = (v: string) => {
    setFromState(v)
    sync({ from: v })
  }
  const setTo = (v: string) => {
    setToState(v)
    sync({ to: v })
  }

  const fetcher = useCallback(
    async (p: ListParams) => {
      const page = await purchasing.listPurchaseOrders(p)
      if (page.summary) setSummary(page.summary)
      return page
    },
    [purchasing],
  )

  const supplierOptions = suppliers.data?.rows.map((s) => ({ value: s.code, label: s.status === 'active' ? s.name : `${s.name} (inactive)` })) ?? (initialSupplier ? [{ value: initialSupplier, label: initialSupplier }] : [])
  const badRange = Boolean(from && to && from > to)
  const fixed = { ...(status !== 'all' ? { status } : {}), ...(from ? { from } : {}), ...(to ? { to: badRange ? from : to } : {}) }
  const money = caps.poMoney

  const columns: Column<PurchaseOrderSummary>[] = [
    {
      key: 'code',
      header: 'PO',
      cell: (p) => (
        <div className="whitespace-nowrap">
          <div className="tnum font-medium text-ink-800">{p.code}</div>
          <div className="text-caption text-ink-400">{count(p.lineCount)} line{p.lineCount === 1 ? '' : 's'}</div>
        </div>
      ),
      csv: (p) => p.code,
    },
    {
      key: 'supplier',
      header: 'Supplier',
      className: 'min-w-[180px]',
      cell: (p) => (
        <div className="min-w-0" title={p.supplier ? `${p.supplier.name}${p.supplier.gstin ? `\nGSTIN ${p.supplier.gstin}` : ''}` : undefined}>
          <div className="line-clamp-2 leading-snug text-ink-800">{p.supplier?.name ?? '—'}</div>
          {p.supplier?.gstin ? <div className="tnum hidden text-caption text-ink-400 xl:block">{p.supplier.gstin}</div> : null}
        </div>
      ),
      csv: (p) => p.supplier?.name ?? '',
    },
    { key: 'gstin', header: 'Supplier GSTIN', csvOnly: true, cell: () => null, csv: (p) => p.supplier?.gstin ?? '' },
    { key: 'orderDate', header: 'Ordered', sortable: true, hideBelow: 'md', cell: (p) => <span className="tnum whitespace-nowrap">{p.orderDate ? date(p.orderDate) : <span className="text-ink-400">Not yet</span>}</span>, csv: (p) => p.orderDate ?? '' },
    {
      key: 'expectedDate',
      header: 'Expected',
      sortable: true,
      hideBelow: 'md',
      cell: (p) => (
        <div className="whitespace-nowrap">
          <div className="tnum">{date(p.expectedDate)}</div>
          {p.overdue ? <StatusBadge label={`${count(p.daysOverdue ?? 0)} d overdue`} tone="danger" /> : null}
        </div>
      ),
      csv: (p) => p.expectedDate ?? '',
    },
    { key: 'overdue', header: 'Days overdue', csvOnly: true, cell: () => null, csv: (p) => p.daysOverdue ?? '' },
    {
      key: 'received',
      header: 'Received',
      hideBelow: 'lg',
      cell: (p) =>
        p.qtyOrdered ? (
          <div className="w-28">
            <div className="tnum text-caption text-ink-500">{count(p.qtyReceived ?? 0)} / {count(p.qtyOrdered)}</div>
            <Progress value={p.qtyReceived ?? 0} max={p.qtyOrdered} label={`${p.code}: ${p.qtyReceived ?? 0} of ${p.qtyOrdered} packs received`} />
          </div>
        ) : (
          '—'
        ),
      csv: (p) => (p.qtyOrdered ? `${p.qtyReceived ?? 0}/${p.qtyOrdered}` : ''),
    },
    // PO money: KDC+ Store pharmacy.edit and up; partners inventory.costs. Ordered at the PO's rates; received is what posted receipts were worth.
    ...(money
      ? [
          { key: 'total', header: 'Ordered value', align: 'right' as const, sortable: true, cell: (p: PurchaseOrderSummary) => (p.totals ? <span className={p.status === 'cancelled' ? 'text-ink-400 line-through' : undefined}>{rupee(p.totals.total)}</span> : '—'), csv: (p: PurchaseOrderSummary) => p.totals?.total ?? '' },
          {
            key: 'receivedValue',
            header: 'Received value',
            align: 'right' as const,
            hideBelow: 'lg' as const,
            cell: (p: PurchaseOrderSummary) => (p.status === 'draft' || p.status === 'cancelled' || !p.receivedValue ? <span className="text-ink-300">—</span> : <span className={p.status === 'closed' && p.totals && p.receivedValue.total < p.totals.total ? 'font-medium text-caution-700' : undefined}>{rupee(p.receivedValue.total)}</span>),
            csv: (p: PurchaseOrderSummary) => p.receivedValue?.total ?? '',
          },
        ]
      : []),
    { key: 'status', header: 'Status', cell: (p) => <StatusBadge label={PO_STATUS_LABEL[p.status] ?? p.status} tone={PO_TONE[p.status] ?? 'neutral'} />, csv: (p) => p.status },
  ]

  const rowActions = (p: PurchaseOrderSummary): RowAction[] => {
    const can = poAbilities(p, caps)
    return [
      { label: 'Open', icon: Eye, onSelect: () => open(p) },
      ...(can.edit ? [{ label: 'Edit draft', icon: Pencil, onSelect: () => router.push(href(`/purchase-orders/${encodeURIComponent(p.code)}/edit`)) }] : []),
      ...(can.order ? [{ label: 'Place order', icon: Send, onSelect: () => actions.order(p) }] : []),
      ...(can.receive ? [{ label: 'Receive stock', icon: PackageCheck, onSelect: () => void actions.receive(p) }] : []),
      ...(can.duplicate ? [{ label: 'Duplicate', icon: Copy, onSelect: () => void actions.duplicate(p) }] : []),
      ...(can.pdf ? [{ label: 'Download PDF', icon: Download, onSelect: () => void actions.pdf(p) }] : []),
      ...(can.close ? [{ label: 'Close short', icon: XCircle, destructive: true, onSelect: () => actions.close(p) }] : []),
      ...(can.cancel ? [{ label: 'Cancel PO', icon: Ban, destructive: true, onSelect: () => actions.cancel(p) }] : []),
    ]
  }

  const k = summary?.kpis
  const tabHref = (t: PoTab) => () => setStatus(t)
  return (
    <>
      <PageHeader title="Purchase orders" description={house ? 'What the KDC+ Store has ordered from suppliers, and how much of it has arrived.' : 'What your store has ordered from suppliers, and how much of it has arrived.'} actions={caps.poEdit && caps.poMoney ? <Button asChild><Link href={href('/purchase-orders/new')}><ClipboardPlus />New purchase order</Link></Button> : undefined} />
      <KpiStrip cols={4} loading={!k}>
        {k ? (
          <>
            <Kpi label="Awaiting receipt" icon={Truck} value={count(k.awaitingReceipt)} hint={money && k.openValue !== null ? `${rupee(k.openValue)} on order` : 'ordered or partly received'} />
            <Kpi label="Overdue" icon={AlarmClock} tone={k.overdue ? 'alert' : 'default'} value={count(k.overdue)} hint={k.overdue ? (money && k.overdueValue !== null ? `${rupee(k.overdueValue)} past the expected date` : 'past the expected date') : 'all on schedule'} />
            <Kpi label="Drafts to place" icon={FilePen} tone={k.drafts ? 'warn' : 'default'} value={count(k.drafts)} hint={k.drafts ? 'not sent to suppliers yet' : 'none waiting'} />
            <Kpi label="Received this month" icon={ClipboardList} value={money && k.receivedThisMonth.value !== null ? rupee(k.receivedThisMonth.value) : count(k.receivedThisMonth.receipts)} hint={`${count(k.receivedThisMonth.receipts)} receipt${k.receivedThisMonth.receipts === 1 ? '' : 's'} against POs`} />
          </>
        ) : null}
      </KpiStrip>
      <CountTabs<PoTab> label="PO status" value={status} onChange={(t) => tabHref(t)()} tabs={TABS.map((t) => ({ key: t, label: TAB_LABEL(t), count: summary ? summary.counts[t] : null, tone: t === 'overdue' ? 'alert' : t === 'draft' ? 'warn' : undefined }))} />
      <DataTable
        key={status}
        fetcher={fetcher}
        columns={columns}
        rowKey={(p) => p.code}
        filters={[{ key: 'supplier', label: 'Suppliers', options: supplierOptions }]}
        initialFilters={initialSupplier ? { supplier: initialSupplier } : undefined}
        initialSearch={initialSearch}
        initialPage={status === (initialStatus ?? 'all') ? initialPage : undefined}
        onQueryChange={onQueryChange}
        fixedFilters={fixed}
        prefsKey={house ? 'kdc-store-purchase-orders' : 'portal-purchase-orders'}
        searchPlaceholder="Search PO, supplier, notes"
        onRowClick={open}
        actions={rowActions}
        reloadSignal={signal}
        rowClassName={(p) => (p.overdue ? 'bg-critical-50/30' : undefined)}
        onExport={onExport}
        exportName={caps.exportCsv ? `${house ? 'kdc-store' : 'pharmacy'}-purchase-orders${status !== 'all' ? `-${status}` : ''}` : undefined}
        emptyTitle={status === 'overdue' ? 'Nothing overdue' : 'No purchase orders'}
        emptyBody={status === 'overdue' ? 'Every open purchase order is within its expected date.' : caps.poEdit ? 'Raise a purchase order, or create drafts from Reorder suggestions.' : 'Purchase orders appear here.'}
        toolbar={
          <div className="flex items-end gap-2">
            <div>
              <Label htmlFor="po-from" className="sr-only">Created from</Label>
              <Input id="po-from" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="Created from" className="h-9 w-[150px]" />
            </div>
            <span className="pb-2 text-caption text-ink-400" aria-hidden>to</span>
            <div>
              <Label htmlFor="po-to" className="sr-only">Created to</Label>
              <Input id="po-to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="Created to" className="h-9 w-[150px]" />
            </div>
          </div>
        }
      />
      {summary?.totals ? (
        <TotalsBar
          label={`${count(summary.totals.orders)} PO${summary.totals.orders === 1 ? '' : 's'}${status === 'all' ? ', not counting cancelled' : ''}`}
          items={[{ label: 'Ordered value', value: rupee(summary.totals.ordered), strong: true }, { label: 'Received value', value: rupee(summary.totals.received), strong: true }]}
        />
      ) : null}
    </>
  )
}

