import type { Metadata } from 'next'
import { PharmacyOverviewScreen } from '@/features/pharmacy-portal/OverviewScreen'

export const metadata: Metadata = { title: 'Pharmacy overview' }

export default function Page() {
  return <PharmacyOverviewScreen />
}
