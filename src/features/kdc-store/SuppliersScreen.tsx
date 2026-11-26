'use client'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { Ban, CheckCircle2, ClipboardPlus, Eye, Pencil, Plus } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { useReloader } from '@/hooks/useReloader'
import { count, date, rupee } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { ListParams, Paged } from '@/types'
import type { Supplier } from '@/services/portal/store'
import { useStoreCaps, useStoreScope } from '../pharmacy-portal/store-scope'
import { openSupplierForm, toggleSupplier } from './supplier-actions'
import { TotalsBar, useListUrl } from './ui'

const filters: FilterDef[] = [{ key: 'status', label: 'Statuses', options: [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }] }]

const pct = (s: Supplier) => s.onTimePct

/**
 * Suppliers with their purchasing record: open orders, value on order (pharmacy.edit),
 * spend over the last 90 days (pharmacy.approve), on-time delivery and lead time, sortable.
 */
export function SuppliersScreen({ initialStatus = 'active', initialSearch, initialPage }: { initialStatus?: string; initialSearch?: string; initialPage?: number }) {
  const router = useRouter()
  const { href, kind, purchasing } = useStoreScope()
  const house = kind === 'admin'
  const caps = useStoreCaps()
  const [signal, reload] = useReloader()
  const onQueryChange = useListUrl(['status'])
  const [page, setPage] = useState<Paged<Supplier> | null>(null)
  const open = (s: Supplier) => router.push(href(`/suppliers/${encodeURIComponent(s.code)}`))
  const fetcher = useCallback(async (p: ListParams) => {
    const r = await purchasing.listSuppliers(p)
    if (p.pageSize <= 100) setPage(r)
    return r
  }, [purchasing])

  const columns: Column<Supplier>[] = [
    {
      key: 'name',
      header: 'Supplier',
      sortable: true,
      className: 'min-w-[200px]',
      cell: (s) => (
        <div className="min-w-0" title={`${s.name}${s.gstin ? `\nGSTIN ${s.gstin}` : ''}`}>
          <div className="line-clamp-2 leading-snug font-medium text-ink-800">{s.name}</div>
          <div className="tnum truncate text-caption text-ink-400">{[s.code, s.city].filter(Boolean).join(' · ')}</div>
        </div>
      ),
      csv: (s) => s.name,
    },
    { key: 'code', header: 'Code', csvOnly: true, cell: () => null, csv: (s) => s.code },
    { key: 'contact', header: 'Contact', hideBelow: 'xl', cell: (s) => <div className="min-w-0 max-w-[220px]"><div className="truncate text-ink-700">{s.contactPerson ?? '—'}</div><div className="tnum truncate text-caption text-ink-400">{s.phone}{s.email ? ` · ${s.email}` : ''}</div></div>, csv: (s) => [s.contactPerson, s.phone, s.email].filter(Boolean).join(' / ') },
    { key: 'gstin', header: 'GSTIN', hideBelow: '2xl', cell: (s) => <span className="tnum">{s.gstin ?? '—'}</span>, csv: (s) => s.gstin ?? '' },
    { key: 'openPurchaseOrders', header: 'Open POs', align: 'right', sortable: true, cell: (s) => (s.openPurchaseOrders ? count(s.openPurchaseOrders) : <span className="text-ink-300">0</span>), csv: (s) => s.openPurchaseOrders ?? '' },
    ...(caps.poMoney ? [{ key: 'openValue', header: 'On order', align: 'right' as const, hideBelow: 'md' as const, cell: (s: Supplier) => (s.openValue ? rupee(s.openValue) : <span className="text-ink-300">—</span>), csv: (s: Supplier) => s.openValue ?? '' }] : []),
    ...(caps.poSpend ? [{ key: 'recentSpend', header: 'Spend, 90 days', align: 'right' as const, sortable: true, hideBelow: 'md' as const, cell: (s: Supplier) => (s.recentSpend ? rupee(s.recentSpend) : <span className="text-ink-300">—</span>), csv: (s: Supplier) => s.recentSpend ?? '' }] : []),
    {
      key: 'onTimePct',
      header: 'On time',
      align: 'right',
      sortable: true,
      hideBelow: 'lg',
      cell: (s) => (pct(s) === null ? <span className="text-ink-300" title="No deliveries with an expected date yet">—</span> : <span className={cn('font-medium', pct(s)! >= 90 ? 'text-vital-700' : pct(s)! >= 70 ? 'text-caution-700' : 'text-critical-700')}>{pct(s)}%</span>),
      csv: (s) => s.onTimePct ?? '',
    },
    { key: 'avgLeadDays', header: 'Lead time', align: 'right', sortable: true, hideBelow: 'lg', cell: (s) => (s.avgLeadDays === null ? <span className="text-ink-300">—</span> : `${s.avgLeadDays} d`), csv: (s) => s.avgLeadDays ?? '' },
    { key: 'lastOrderDate', header: 'Last order', sortable: true, hideBelow: 'xl', cell: (s) => <span className="tnum whitespace-nowrap">{date(s.lastOrderDate)}</span>, csv: (s) => s.lastOrderDate ?? '' },
    { key: 'terms', header: 'Terms', align: 'right', hideBelow: '2xl', cell: (s) => (s.paymentTermsDays ? `${s.paymentTermsDays} d` : 'On delivery'), csv: (s) => s.paymentTermsDays },
    { key: 'status', header: 'Status', cell: (s) => <StatusBadge status={s.status} />, csv: (s) => s.status },
  ]

  const actions = (s: Supplier): RowAction[] => [
    { label: 'Open', icon: Eye, onSelect: () => open(s) },
    ...(caps.poEdit
      ? [
          ...(s.status === 'active' ? [{ label: 'New purchase order', icon: ClipboardPlus, onSelect: () => router.push(href(`/purchase-orders/new?supplier=${encodeURIComponent(s.code)}`)) }] : []),
          { label: 'Purchase orders', icon: Eye, onSelect: () => router.push(href(`/purchase-orders?supplier=${encodeURIComponent(s.code)}`)) },
          { label: 'Edit', icon: Pencil, onSelect: () => openSupplierForm(s, reload, purchasing, house) },
          s.status === 'active' ? { label: 'Deactivate', icon: Ban, destructive: true, onSelect: () => toggleSupplier(s, reload, purchasing) } : { label: 'Activate', icon: CheckCircle2, onSelect: () => toggleSupplier(s, reload, purchasing) },
        ]
      : []),
  ]
  // Totals when the whole list fits on the page (suppliers are few).
  const all = page && page.total <= page.rows.length ? page.rows : null
  return (
    <>
      <PageHeader title="Suppliers" description={`Distributors ${house ? 'the KDC+ Store buys' : 'your store buys'} from, with how they deliver. On time: first delivery by the expected date; lead time: order to first delivery.`} actions={caps.poEdit ? <Button onClick={() => openSupplierForm(null, (s) => open(s), purchasing, house)}><Plus />Add supplier</Button> : undefined} />
      <DataTable
        fetcher={fetcher}
        columns={columns}
        rowKey={(s) => s.code}
        filters={filters}
        initialFilters={initialStatus ? { status: initialStatus } : undefined}
        initialSearch={initialSearch}
        initialPage={initialPage}
        onQueryChange={onQueryChange}
        prefsKey={house ? 'kdc-store-suppliers' : 'portal-suppliers'}
        searchPlaceholder="Search name, code, GSTIN, phone"
        onRowClick={open}
        actions={actions}
        reloadSignal={signal}
        exportName={house ? 'kdc-store-suppliers' : 'pharmacy-suppliers'}
        emptyTitle="No suppliers"
        emptyBody="Add the distributors you buy from to raise purchase orders."
      />
      {all?.length ? (
        <TotalsBar
          label={`${count(all.length)} supplier${all.length === 1 ? '' : 's'}`}
          items={[
            { label: 'Open POs', value: count(all.reduce((t, s) => t + (s.openPurchaseOrders ?? 0), 0)) },
            ...(caps.poMoney ? [{ label: 'On order', value: rupee(all.reduce((t, s) => t + (s.openValue ?? 0), 0)), strong: true }] : []),
            ...(caps.poSpend ? [{ label: 'Spend, 90 days', value: rupee(all.reduce((t, s) => t + (s.recentSpend ?? 0), 0)), strong: true }] : []),
          ]}
        />
      ) : null}
    </>
  )
}
