import type { Metadata } from 'next'
import { HospitalSchedulesScreen } from '@/features/hospital/HospitalSchedulesScreen'

export const metadata: Metadata = { title: 'Doctor schedules' }

export default function Page() {
  return <HospitalSchedulesScreen />
}
