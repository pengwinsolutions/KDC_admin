import type { Metadata } from 'next'
import { RecallsScreen } from '@/features/recalls/RecallsScreen'

export const metadata: Metadata = { title: 'Batch recalls' }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?status=active|closed|all` (active by default), `?q=`, `?page=`. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const status = one(sp.status)
  return <RecallsScreen initialStatus={status === 'closed' ? 'closed' : status === 'all' ? '' : 'active'} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
