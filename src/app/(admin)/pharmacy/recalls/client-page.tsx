'use client'
import { useSearchRecord } from '@/lib/static-route'
import { RecallsScreen } from '@/features/recalls/RecallsScreen'

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?status=active|closed|all` (active by default), `?q=`, `?page=`. */
export function ClientPage() {
  const sp = useSearchRecord()
  const status = one(sp.status)
  return <RecallsScreen initialStatus={status === 'closed' ? 'closed' : status === 'all' ? '' : 'active'} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
