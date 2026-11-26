import type { Metadata } from 'next'
import type { PoTab } from '@/features/kdc-store/PurchaseOrdersScreen'
import { PortalPurchaseOrdersScreen } from '@/features/pharmacy-portal/purchasing/PortalPurchaseOrdersScreen'

// Kept here: a client module's constants aren't usable in a server component.
const PO_TABS: PoTab[] = ['all', 'draft', 'ordered', 'partially_received', 'overdue', 'received', 'closed', 'cancelled']

export const metadata: Metadata = { title: 'Purchase orders' }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const day = (v: string | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined)

/** `?status=` (a status or `overdue`) opens a tab, `?supplier=<code>` filters to one supplier; `q`, `page`, `from`, `to` keep the rest of the view. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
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
