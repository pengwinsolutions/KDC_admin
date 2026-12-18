import type { Metadata } from 'next'
import { HospitalFeesScreen } from '@/features/hospital/HospitalFeesScreen'

export const metadata: Metadata = { title: 'Doctors & fees' }

export default function Page() {
  return <HospitalFeesScreen />
}
