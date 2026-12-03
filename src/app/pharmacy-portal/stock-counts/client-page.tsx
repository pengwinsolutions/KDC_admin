'use client'
import { useSearchRecord } from '@/lib/static-route'
import { StockCountsScreen, type CountTab } from '@/features/pharmacy-portal/stock-counts/StockCountsScreen'

const TABS: CountTab[] = ['all', 'counting', 'submitted', 'approved', 'cancelled']
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?status=` opens a tab; `q` and `page` keep the view. */
export function ClientPage() {
  const sp = useSearchRecord()
  const status = one(sp.status) as CountTab | undefined
  return <StockCountsScreen key={status ?? ''} initialStatus={status && TABS.includes(status) ? status : undefined} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
