import type { Metadata } from 'next'
import { PharmacyReceiptsScreen, type ReceiptTab } from '@/features/pharmacy-portal/ReceiptsScreen'

export const metadata: Metadata = { title: 'KDC+ Store receipts' }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const TABS: ReceiptTab[] = ['', 'draft', 'posted', 'cancelled']

/** `?status=draft|posted|cancelled` opens a tab; `?q=` and `?page=` keep the search and page. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const status = (one(sp.status) ?? '') as ReceiptTab
  return <PharmacyReceiptsScreen key={status} initialStatus={TABS.includes(status) ? status : ''} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
