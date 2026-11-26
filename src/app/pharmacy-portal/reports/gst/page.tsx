import type { Metadata } from 'next'
import { PharmacyGstRegistersScreen } from '@/features/pharmacy-portal/finance/GstRegistersScreen'

export const metadata: Metadata = { title: 'GST registers' }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?tab=purchases` and `?month=YYYY-MM` open a register and month (default: sales, this month). */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  const month = one(sp.month)
  return <PharmacyGstRegistersScreen initialTab={one(sp.tab) === 'purchases' ? 'purchases' : 'sales'} initialMonth={month && /^\d{4}-\d{2}$/.test(month) ? month : undefined} />
}
