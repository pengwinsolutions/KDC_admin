import type { Metadata } from 'next'
import { HospitalDashboardScreen } from '@/features/hospital/HospitalDashboardScreen'

export const metadata: Metadata = { title: 'Hospital dashboard' }

export default function Page() {
  return <HospitalDashboardScreen />
}
