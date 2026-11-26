import type { Metadata } from 'next'
import { PharmacySettlementsScreen } from '@/features/pharmacy-portal/finance/SettlementsScreen'

export const metadata: Metadata = { title: 'Settlements' }

export default function Page() {
  return <PharmacySettlementsScreen />
}
