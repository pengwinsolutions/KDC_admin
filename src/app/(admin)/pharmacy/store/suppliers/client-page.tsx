'use client'
import { useSearchRecord } from '@/lib/static-route'
import { SuppliersScreen } from '@/features/kdc-store/SuppliersScreen'

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?status=active|inactive|all` (active by default), `?q=`, `?page=`. */
export function ClientPage() {
  const sp = useSearchRecord()
  const status = one(sp.status)
  return <SuppliersScreen initialStatus={status === 'inactive' ? 'inactive' : status === 'all' ? '' : 'active'} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
