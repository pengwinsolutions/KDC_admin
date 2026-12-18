import type { Metadata } from 'next'
import { HospitalAppointmentsScreen } from '@/features/hospital/HospitalAppointmentsScreen'

export const metadata: Metadata = { title: 'Completed' }

export default function Page() {
  return <HospitalAppointmentsScreen view="completed" />
}
