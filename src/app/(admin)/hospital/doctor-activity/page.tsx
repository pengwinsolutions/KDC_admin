import type { Metadata } from 'next'
import { HospitalDoctorActivityScreen } from '@/features/hospital/HospitalDoctorActivityScreen'

export const metadata: Metadata = { title: 'Doctor activity' }

export default function Page() {
  return <HospitalDoctorActivityScreen />
}
