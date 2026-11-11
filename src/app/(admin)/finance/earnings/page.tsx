import type { Metadata } from 'next'
import { EarningsScreen } from '@/features/earnings/EarningsScreen'

export const metadata: Metadata = { title: 'Doctor earnings' }

export default function Page() {
  return <EarningsScreen />
}
