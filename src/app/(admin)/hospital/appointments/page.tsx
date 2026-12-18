import type { Metadata } from 'next'
import { HospitalAppointmentsScreen } from '@/features/hospital/HospitalAppointmentsScreen'

export const metadata: Metadata = { title: 'Hospital appointments' }

export default function Page() {
  return <HospitalAppointmentsScreen />
}
