import type { Metadata } from 'next'
import { HospitalNeedsDoctorScreen } from '@/features/hospital/HospitalNeedsDoctorScreen'

export const metadata: Metadata = { title: 'Needs a doctor' }

export default function Page() {
  return <HospitalNeedsDoctorScreen />
}
