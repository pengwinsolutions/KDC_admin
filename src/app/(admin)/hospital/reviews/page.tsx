import type { Metadata } from 'next'
import { HospitalReviewsScreen } from '@/features/hospital/HospitalReviewsScreen'

export const metadata: Metadata = { title: 'Patient reviews' }

export default function Page() {
  return <HospitalReviewsScreen />
}
