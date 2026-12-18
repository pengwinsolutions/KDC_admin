import type { Metadata } from 'next'
import { HospitalActivityScreen } from '@/features/hospital/HospitalActivityScreen'

export const metadata: Metadata = { title: 'Activity log' }

export default function Page() {
  return <HospitalActivityScreen />
}
