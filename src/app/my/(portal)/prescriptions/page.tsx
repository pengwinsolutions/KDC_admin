import type { Metadata } from 'next'
import { PatientPrescriptionsScreen } from '@/features/patient-portal/PrescriptionsScreen'

export const metadata: Metadata = { title: 'Prescriptions' }

export default function Page() {
  return <PatientPrescriptionsScreen />
}
