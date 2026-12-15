import type { Metadata } from 'next'
import { NewDoctorScreen } from '@/features/doctors/DoctorFormScreen'

export const metadata: Metadata = { title: 'Add doctor' }

export default function Page() {
  return <NewDoctorScreen forHospital />
}
