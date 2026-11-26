import type { Metadata } from 'next'
import { NewDoctorScreen } from '@/features/doctors/DoctorFormScreen'

export const metadata: Metadata = { title: 'Invite doctor' }

export default function Page() {
  return <NewDoctorScreen />
}
