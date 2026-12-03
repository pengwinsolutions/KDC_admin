'use client'
import { useSearchRecord } from '@/lib/static-route'
import { PharmacyReceiptsScreen, type ReceiptTab } from '@/features/pharmacy-portal/ReceiptsScreen'

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
const TABS: ReceiptTab[] = ['', 'draft', 'posted', 'cancelled']

/** `?status=draft|posted|cancelled` opens a tab; `?q=` and `?page=` keep the search and page. */
export function ClientPage() {
  const sp = useSearchRecord()
  const status = (one(sp.status) ?? '') as ReceiptTab
  return <PharmacyReceiptsScreen key={status} initialStatus={TABS.includes(status) ? status : ''} initialSearch={one(sp.q)?.slice(0, 100) || undefined} initialPage={Number(one(sp.page)) || undefined} />
}
