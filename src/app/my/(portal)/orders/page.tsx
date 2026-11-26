import type { Metadata } from 'next'
import { PatientOrdersScreen } from '@/features/patient-portal/OrdersScreen'

export const metadata: Metadata = { title: 'Medicine orders' }

export default function Page() {
  return <PatientOrdersScreen />
}
