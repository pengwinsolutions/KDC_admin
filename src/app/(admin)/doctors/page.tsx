import type { Metadata } from 'next'
import { DoctorsScreen } from '@/features/doctors/DoctorsScreen'

export const metadata: Metadata = { title: 'Doctors' }

export default function Page() {
  return <DoctorsScreen />
}
