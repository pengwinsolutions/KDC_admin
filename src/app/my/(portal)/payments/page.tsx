import type { Metadata } from 'next'
import { PatientPaymentsScreen } from '@/features/patient-portal/PaymentsScreen'

export const metadata: Metadata = { title: 'Payments & invoices' }

export default function Page() {
  return <PatientPaymentsScreen />
}
