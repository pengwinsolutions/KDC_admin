'use client'
import { useSearchRecord } from '@/lib/static-route'
import type { PoTab } from '@/features/kdc-store/PurchaseOrdersScreen'
import { PortalPurchaseOrdersScreen } from '@/features/pharmacy-portal/purchasing/PortalPurchaseOrdersScreen'

const PO_TABS: PoTab[] = ['all', 'draft', 'ordered', 'partially_received', 'overdue', 'received', 'closed', 'cancelled']

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const day = (v: string | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined)

/** `?status=` (a status or `overdue`) opens a tab, `?supplier=<code>` filters to one supplier; `q`, `page`, `from`, `to` keep the rest of the view. */
export function ClientPage() {
  const sp = useSearchRecord()
  const status = one(sp.status) as PoTab | undefined
  const supplier = one(sp.supplier)?.slice(0, 30)
  return (
    <PortalPurchaseOrdersScreen
      key={`${status ?? ''}:${supplier ?? ''}`}
      initialStatus={status && PO_TABS.includes(status) ? status : undefined}
      initialSupplier={supplier || undefined}
      initialSearch={one(sp.q)?.slice(0, 100) || undefined}
      initialPage={Number(one(sp.page)) || undefined}
      initialFrom={day(one(sp.from))}
      initialTo={day(one(sp.to))}
    />
  )
}
