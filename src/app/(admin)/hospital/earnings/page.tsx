import type { Metadata } from 'next'
import { HospitalEarningsScreen } from '@/features/hospital/HospitalEarningsScreen'

export const metadata: Metadata = { title: 'Hospital earnings' }

export default function Page() {
  return <HospitalEarningsScreen />
}
