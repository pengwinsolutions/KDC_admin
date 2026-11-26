import type { Metadata } from 'next'
import { StoreOverviewScreen, type RangeDays } from '@/features/kdc-store/StoreOverviewScreen'

export const metadata: Metadata = { title: 'KDC+ Store' }

/** `?range=7|30|90` (days) sets the dashboard period. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).range
  const range = Number(Array.isArray(raw) ? raw[0] : raw) as RangeDays
  return <StoreOverviewScreen initialRange={[7, 30, 90].includes(range) ? range : 30} />
}
