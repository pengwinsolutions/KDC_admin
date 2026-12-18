import type { Metadata } from 'next'
import { HospitalAppointmentsScreen } from '@/features/hospital/HospitalAppointmentsScreen'

export const metadata: Metadata = { title: 'No-shows' }

export default function Page() {
  return <HospitalAppointmentsScreen view="no_show" />
}
