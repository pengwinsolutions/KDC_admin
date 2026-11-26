'use client'
import Link from 'next/link'
import { useCallback } from 'react'
import { ArrowLeft, Ban, CheckCircle2, ClipboardPlus, Pencil } from 'lucide-react'
import { ErrorState, KV, PageHeader, Panel, StatusBadge } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { date, dateTime, rupee } from '@/lib/format'
import { PO_STATUS_LABEL, PO_TONE } from '@/services/portal/store'
import { RECEIPT_TONE } from '../pharmacy-portal/ReceiptsScreen'
import { useStoreCaps, useStoreScope } from '../pharmacy-portal/store-scope'
import { openSupplierForm, toggleSupplier } from './supplier-actions'

export function SupplierScreen({ code }: { code: string }) {
  const { href, kind, purchasing } = useStoreScope()
  const caps = useStoreCaps()
  const fetchSupplier = useCallback(() => purchasing.getSupplier(code), [code, purchasing])
  const res = useResource(fetchSupplier, code)
  const s = res.data
  const reload = res.reload

  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!s) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }
  return (
    <>
      <Link href={href('/suppliers')} className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
        <ArrowLeft className="size-3.5" />
        Suppliers
      </Link>
      <PageHeader
        title={s.name}
        description={[s.code, s.city, s.state].filter(Boolean).join(' · ')}
        actions={
          <>
            <StatusBadge status={s.status} />
            {caps.poEdit ? (
              <>
                <Button variant={s.status === 'active' ? 'destructive-soft' : 'secondary'} onClick={() => toggleSupplier(s, reload, purchasing)}>{s.status === 'active' ? <><Ban />Deactivate</> : <><CheckCircle2 />Activate</>}</Button>
                <Button variant="secondary" onClick={() => openSupplierForm(s, reload, purchasing, kind === 'admin')}><Pencil />Edit</Button>
                {s.status === 'active' && caps.poMoney ? <Button asChild><Link href={href(`/purchase-orders/new?supplier=${encodeURIComponent(s.code)}`)}><ClipboardPlus />New purchase order</Link></Button> : null}
              </>
            ) : null}
          </>
        }
      />
      <Panel title="Details">
        <KV
          items={[
            ['Contact', s.contactPerson ?? '—'],
            ['Phone', s.phone || '—'],
            ['Email', s.email ?? '—'],
            ['GSTIN', s.gstin ?? '—'],
            ['Drug licence', s.dlNumber ?? '—'],
            ['Address', [s.addressLine, s.city, s.state, s.pincode].filter(Boolean).join(', ') || '—'],
            ['Payment terms', s.paymentTermsDays ? `${s.paymentTermsDays} days` : 'On delivery'],
            ['Notes', s.notes ?? '—'],
          ]}
        />
      </Panel>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Panel title="Recent purchase orders" flush actions={<Button variant="ghost" size="sm" asChild><Link href={href(`/purchase-orders?supplier=${encodeURIComponent(s.code)}`)}>All</Link></Button>}>
          <SimpleTable
            rows={s.purchaseOrders}
            rowKey={(p) => p.code}
            href={(p) => href(`/purchase-orders/${encodeURIComponent(p.code)}`)}
            caption={`Purchase orders with ${s.name}`}
            emptyTitle="No purchase orders yet"
            columns={[
              { key: 'code', header: 'PO', cell: (p) => <span className="tnum whitespace-nowrap">{p.code}</span> },
              { key: 'date', header: 'Ordered', hideBelow: 'sm', cell: (p) => <span className="tnum whitespace-nowrap">{date(p.orderDate ?? p.createdAt)}</span> },
              // PO totals: pharmacy.edit and up.
              ...(caps.poMoney ? [{ key: 'total', header: 'Total', align: 'right' as const, cell: (p: (typeof s.purchaseOrders)[number]) => (p.totals ? rupee(p.totals.total) : '—') }] : []),
              { key: 'status', header: 'Status', cell: (p) => <StatusBadge label={PO_STATUS_LABEL[p.status] ?? p.status} tone={PO_TONE[p.status] ?? 'neutral'} /> },
            ]}
          />
        </Panel>
        <Panel title="Recent receipts" flush>
          <SimpleTable
            rows={s.receipts}
            rowKey={(r) => r.code}
            href={(r) => href(`/receipts/${encodeURIComponent(r.code)}`)}
            caption={`Receipts from ${s.name}`}
            emptyTitle="No receipts yet"
            columns={[
              { key: 'code', header: 'Receipt', cell: (r) => <span className="tnum whitespace-nowrap">{r.code}</span> },
              { key: 'inv', header: 'Invoice', hideBelow: 'sm', cell: (r) => <span className="tnum">{r.supplierInvoiceNo ?? '—'}</span> },
              { key: 'when', header: 'Posted / created', hideBelow: 'md', cell: (r) => <span className="whitespace-nowrap">{dateTime(r.postedAt ?? r.createdAt)}</span> },
              { key: 'status', header: 'Status', cell: (r) => <StatusBadge label={r.status === 'posted' ? 'Posted' : r.status === 'draft' ? 'Draft' : 'Cancelled'} tone={RECEIPT_TONE[r.status as keyof typeof RECEIPT_TONE] ?? 'neutral'} /> },
            ]}
          />
        </Panel>
      </div>
    </>
  )
}
