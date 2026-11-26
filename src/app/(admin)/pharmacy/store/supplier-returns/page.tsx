import type { Metadata } from 'next'
import { SupplierReturnsScreen, type ReturnTab } from '@/features/pharmacy-portal/purchasing/SupplierReturnsScreen'

export const metadata: Metadata = { title: 'Supplier returns' }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const TABS: ReturnTab[] = ['all', 'draft', 'dispatched', 'credited', 'closed', 'cancelled']

/** The KDC+ Store's supplier returns (debit notes): the Partner portal's screen in the store's scope. `?status=`, `?supplier=`, `?q=`, `?page=`. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const status = one(sp.status) as ReturnTab | undefined
  return <SupplierReturnsScreen initialStatus={status && TABS.includes(status) ? status : undefined} initialSupplier={one(sp.supplier)?.slice(0, 30) || undefined} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
