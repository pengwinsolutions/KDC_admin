'use client'
import { useSearchRecord } from '@/lib/static-route'
import { SupplierReturnsScreen, type ReturnTab } from '@/features/pharmacy-portal/purchasing/SupplierReturnsScreen'

const TABS: ReturnTab[] = ['all', 'draft', 'dispatched', 'credited', 'closed', 'cancelled']
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?status=` opens a tab, `?supplier=<code>` filters; `q` and `page` keep the view. */
export function ClientPage() {
  const sp = useSearchRecord()
  const status = one(sp.status) as ReturnTab | undefined
  const supplier = one(sp.supplier)?.slice(0, 30)
  return <SupplierReturnsScreen key={`${status ?? ''}:${supplier ?? ''}`} initialStatus={status && TABS.includes(status) ? status : undefined} initialSupplier={supplier || undefined} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
