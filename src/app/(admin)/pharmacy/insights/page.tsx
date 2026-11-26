import type { Metadata } from 'next'
import { KpiScreen } from '@/features/pharmacy-finance/KpiScreen'

export const metadata: Metadata = { title: 'Partner KPIs' }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** `?from=YYYY-MM-DD&to=YYYY-MM-DD` (default: the last 30 days). */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams
  return <KpiScreen initialFrom={one(sp.from)} initialTo={one(sp.to)} />
}
