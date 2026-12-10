import type { Metadata } from 'next'
import { PharmacyOverviewScreen } from '@/features/pharmacy-portal/OverviewScreen'

export const metadata: Metadata = { title: { absolute: 'Pharmacy overview · KDC+ Pharmacy' } }

export default function Page() {
  return <PharmacyOverviewScreen />
}
