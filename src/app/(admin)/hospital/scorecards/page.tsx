import type { Metadata } from 'next'
import { HospitalScorecardsScreen } from '@/features/hospital/HospitalScorecardsScreen'

export const metadata: Metadata = { title: 'Doctor scorecards' }

export default function Page() {
  return <HospitalScorecardsScreen />
}
