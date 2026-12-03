'use client'
import { useSearchRecord } from '@/lib/static-route'
import { StoreOverviewScreen, type RangeDays } from '@/features/kdc-store/StoreOverviewScreen'

/** `?range=7|30|90` (days) sets the dashboard period. */
export function ClientPage() {
  const raw = useSearchRecord().range
  const range = Number(Array.isArray(raw) ? raw[0] : raw) as RangeDays
  return <StoreOverviewScreen initialRange={[7, 30, 90].includes(range) ? range : 30} />
}
