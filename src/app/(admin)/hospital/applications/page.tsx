import type { Metadata } from 'next'
import { HospitalDoctorsScreen } from '@/features/doctors/HospitalDoctorsScreen'

export const metadata: Metadata = { title: 'Doctor applications' }

export default function Page() {
  return <HospitalDoctorsScreen stage="applications" />
}
