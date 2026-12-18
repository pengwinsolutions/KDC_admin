import type { Metadata } from 'next'
import { HospitalReportsScreen } from '@/features/hospital/HospitalReportsScreen'

export const metadata: Metadata = { title: 'Reports' }

export default function Page() {
  return <HospitalReportsScreen />
}
