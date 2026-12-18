import type { Metadata } from 'next'
import { HospitalRegistrationsScreen } from '@/features/hospital/HospitalRegistrationsScreen'

export const metadata: Metadata = { title: 'Registrations & documents' }

export default function Page() {
  return <HospitalRegistrationsScreen />
}
