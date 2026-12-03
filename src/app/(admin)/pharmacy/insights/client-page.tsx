'use client'
import { useSearchRecord } from '@/lib/static-route'
import { KpiScreen } from '@/features/pharmacy-finance/KpiScreen'

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?from=YYYY-MM-DD&to=YYYY-MM-DD` (default: the last 30 days). */
export function ClientPage() {
  const sp = useSearchRecord()
  return <KpiScreen initialFrom={one(sp.from)} initialTo={one(sp.to)} />
}
