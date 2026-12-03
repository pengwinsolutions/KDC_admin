'use client'
import { useSearchRecord } from '@/lib/static-route'
import { RecallsScreen, type RecallTab } from '@/features/pharmacy-portal/recalls/RecallsScreen'

const TABS: RecallTab[] = ['pending', 'active', 'closed', 'all']
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?tab=pending|closed|all` (active by default); `q` and `page` keep the view. */
export function ClientPage() {
  const sp = useSearchRecord()
  const tab = one(sp.tab) as RecallTab | undefined
  return <RecallsScreen key={tab ?? ''} initialTab={tab && TABS.includes(tab) ? tab : undefined} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
