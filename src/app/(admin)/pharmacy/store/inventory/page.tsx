import type { Metadata } from 'next'
import { PharmacyInventoryScreen } from '@/features/pharmacy-portal/InventoryScreen'

export const metadata: Metadata = { title: 'KDC+ Store inventory' }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?stock=low|out|ok` and `?expiry=expired|30|90` open the list filtered (the Overview's tiles link here); `?q=` and `?page=` keep the search and page. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const stock = one(sp.stock)
  const expiry = one(sp.expiry)
  const initial: Record<string, string> = {}
  if (stock && ['low', 'out', 'ok'].includes(stock)) initial.stock = stock
  if (expiry && ['expired', '30', '90'].includes(expiry)) initial.expiry = expiry
  return <PharmacyInventoryScreen initial={initial} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
