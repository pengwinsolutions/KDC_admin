import type { Metadata } from 'next'
import { PharmacyOrdersScreen, type OrderTab } from '@/features/pharmacy-portal/OrdersScreen'

// Kept here: a client module's constants aren't usable in a server component.
const TABS: OrderTab[] = ['', 'placed', 'confirmed', 'packed', 'out_for_delivery', 'delivery_failed', 'delivered', 'cancelled', 'returned']

export const metadata: Metadata = { title: 'KDC+ Store orders' }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?status=` opens a tab; `?rx=`, `?q=` and `?page=` keep the filter, search and page. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const status = (one(sp.status) ?? '') as OrderTab
  const rx = one(sp.rx)
  return <PharmacyOrdersScreen key={status} initialStatus={TABS.includes(status) ? status : ''} initialRx={rx && ['pending', 'required', 'none'].includes(rx) ? rx : undefined} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
