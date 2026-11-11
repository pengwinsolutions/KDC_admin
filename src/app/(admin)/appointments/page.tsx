import type { Metadata } from 'next'
import { AppointmentsScreen } from '@/features/appointments/AppointmentsScreen'

export const metadata: Metadata = { title: 'Appointments' }

export default function Page() {
  return <AppointmentsScreen />
}
