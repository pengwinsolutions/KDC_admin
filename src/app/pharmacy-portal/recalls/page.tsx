import type { Metadata } from 'next'
import { RecallsScreen, type RecallTab } from '@/features/pharmacy-portal/recalls/RecallsScreen'

export const metadata: Metadata = { title: 'Recalls' }

const TABS: RecallTab[] = ['pending', 'active', 'closed', 'all']
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?tab=pending|closed|all` (active by default); `q` and `page` keep the view. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const tab = one(sp.tab) as RecallTab | undefined
  return <RecallsScreen key={tab ?? ''} initialTab={tab && TABS.includes(tab) ? tab : undefined} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
