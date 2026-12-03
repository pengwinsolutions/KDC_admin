'use client'
import { useSearchRecord } from '@/lib/static-route'
import { SettlementsScreen } from '@/features/pharmacy-finance/SettlementsScreen'

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const STATUSES = ['draft', 'approved', 'paid', 'void']

/** `?status=draft|approved|paid|void`, `?pharmacy=<code>`, `?q=`, `?page=`. */
export function ClientPage() {
  const sp = useSearchRecord()
  const status = one(sp.status)
  return <SettlementsScreen initialStatus={status && STATUSES.includes(status) ? status : undefined} initialPharmacy={one(sp.pharmacy) || undefined} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
