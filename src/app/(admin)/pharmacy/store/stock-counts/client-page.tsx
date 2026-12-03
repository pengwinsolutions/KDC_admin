'use client'
import { useSearchRecord } from '@/lib/static-route'
import { StockCountsScreen, type CountTab } from '@/features/pharmacy-portal/stock-counts/StockCountsScreen'

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const TABS: CountTab[] = ['all', 'counting', 'submitted', 'approved', 'cancelled']

/** The KDC+ Store's stock counts: the Partner portal's screen in the store's scope. `?status=`, `?q=`, `?page=`. */
export function ClientPage() {
  const sp = useSearchRecord()
  const status = one(sp.status) as CountTab | undefined
  return <StockCountsScreen initialStatus={status && TABS.includes(status) ? status : undefined} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
