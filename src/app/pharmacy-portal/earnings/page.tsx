import type { Metadata } from 'next'
import { PharmacyEarningsScreen } from '@/features/pharmacy-portal/EarningsScreen'

export const metadata: Metadata = { title: 'Earnings' }

export default function Page() {
  return <PharmacyEarningsScreen />
}
