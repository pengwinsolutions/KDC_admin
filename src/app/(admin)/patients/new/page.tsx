import type { Metadata } from 'next'
import { NewPatientScreen } from '@/features/patients/PatientFormScreen'

export const metadata: Metadata = { title: 'Add patient' }

export default function Page() {
  return <NewPatientScreen />
}
