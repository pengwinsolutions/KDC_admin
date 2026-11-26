import type { Metadata } from 'next'
import { SuppliersScreen } from '@/features/kdc-store/SuppliersScreen'

export const metadata: Metadata = { title: 'Suppliers' }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?status=active|inactive|all` (active by default), `?q=`, `?page=`. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const status = one(sp.status)
  return <SuppliersScreen initialStatus={status === 'inactive' ? 'inactive' : status === 'all' ? '' : 'active'} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
