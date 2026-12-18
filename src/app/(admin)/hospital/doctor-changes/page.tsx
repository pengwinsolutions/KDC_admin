import type { Metadata } from 'next'
import { HospitalDoctorChangesScreen } from '@/features/hospital/HospitalDoctorChangesScreen'

export const metadata: Metadata = { title: 'Doctor changes' }

export default function Page() {
  return <HospitalDoctorChangesScreen />
}
