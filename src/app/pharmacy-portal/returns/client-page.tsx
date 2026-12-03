'use client'
import { useSearchRecord } from '@/lib/static-route'
import { PharmacyReturnsScreen, type ReturnTab } from '@/features/pharmacy-portal/returns/ReturnsScreen'

// Values from a client module can't be read on the server: the tabs are listed here too.
const RETURN_TABS: ReturnTab[] = ['requested', 'approved', 'received', 'refunded', 'rejected', '']
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?status=approved|received|refunded|rejected|all` opens a tab (default: to review); `?q=` and `?page=` keep the search and page. */
export function ClientPage() {
  const sp = useSearchRecord()
  const raw = one(sp.status)
  const status = (raw === 'all' ? '' : (raw ?? 'requested')) as ReturnTab
  return <PharmacyReturnsScreen key={status} initialStatus={RETURN_TABS.includes(status) ? status : 'requested'} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
