import type { Metadata } from 'next'
import { ReturnsScreen } from '@/features/pharmacy-returns/ReturnsScreen'

export const metadata: Metadata = { title: 'Pharmacy returns' }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?status=requested|approved|received|refunded|rejected|cancelled|all` (requested by default), `?pharmacy=<code>`, `?q=`, `?page=`. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  return <ReturnsScreen initialStatus={one(sp.status) || 'requested'} initialPharmacy={one(sp.pharmacy) || undefined} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
