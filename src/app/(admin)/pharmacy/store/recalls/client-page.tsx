'use client'
import { useSearchRecord } from '@/lib/static-route'
import { RecallsScreen, type RecallTab } from '@/features/pharmacy-portal/recalls/RecallsScreen'

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const TABS: RecallTab[] = ['pending', 'active', 'closed', 'all']

/** Recalls that reached the KDC+ Store (its inbox: acknowledge, return to supplier). KDC+'s own list of every recall is /pharmacy/recalls. */
export function ClientPage() {
  const sp = useSearchRecord()
  const tab = one(sp.tab) as RecallTab | undefined
  return <RecallsScreen initialTab={tab && TABS.includes(tab) ? tab : undefined} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
