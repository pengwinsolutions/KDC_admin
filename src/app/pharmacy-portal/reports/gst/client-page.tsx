'use client'
import { useSearchRecord } from '@/lib/static-route'
import { PharmacyGstRegistersScreen } from '@/features/pharmacy-portal/finance/GstRegistersScreen'

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?tab=purchases` and `?month=YYYY-MM` open a register and month (default: sales, this month). */
export function ClientPage() {
  const sp = useSearchRecord()
  const month = one(sp.month)
  return <PharmacyGstRegistersScreen initialTab={one(sp.tab) === 'purchases' ? 'purchases' : 'sales'} initialMonth={month && /^\d{4}-\d{2}$/.test(month) ? month : undefined} />
}
