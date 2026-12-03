'use client'
import { useSearchRecord } from '@/lib/static-route'
import { PharmacyOrdersScreen, type OrderTab } from '@/features/pharmacy-portal/OrdersScreen'

const TABS: OrderTab[] = ['', 'late', 'placed', 'confirmed', 'packed', 'out_for_delivery', 'delivery_failed', 'delivered', 'cancelled', 'returned']

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?status=` opens a tab; `?rx=`, `?q=` and `?page=` keep the filter, search and page. */
export function ClientPage() {
  const sp = useSearchRecord()
  const status = (one(sp.status) ?? '') as OrderTab
  const rx = one(sp.rx)
  return <PharmacyOrdersScreen key={status} initialStatus={TABS.includes(status) ? status : ''} initialRx={rx && ['pending', 'required', 'none'].includes(rx) ? rx : undefined} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
