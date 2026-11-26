import type { Metadata } from 'next'
import { SettlementsScreen } from '@/features/pharmacy-finance/SettlementsScreen'

export const metadata: Metadata = { title: 'Pharmacy settlements' }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const STATUSES = ['draft', 'approved', 'paid', 'void']

/** `?status=draft|approved|paid|void`, `?pharmacy=<code>`, `?q=`, `?page=`. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const status = one(sp.status)
  return <SettlementsScreen initialStatus={status && STATUSES.includes(status) ? status : undefined} initialPharmacy={one(sp.pharmacy) || undefined} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
