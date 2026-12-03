'use client'
import { useSearchRecord } from '@/lib/static-route'
import { ReturnsScreen } from '@/features/pharmacy-returns/ReturnsScreen'

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?status=requested|approved|received|refunded|rejected|cancelled|all` (requested by default), `?pharmacy=<code>`, `?q=`, `?page=`. */
export function ClientPage() {
  const sp = useSearchRecord()
  return <ReturnsScreen initialStatus={one(sp.status) || 'requested'} initialPharmacy={one(sp.pharmacy) || undefined} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
