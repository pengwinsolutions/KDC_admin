import type { Metadata } from 'next'
import { LabsHomeScreen } from '@/features/patient-portal/labs/LabsHomeScreen'

export const metadata: Metadata = { title: 'Lab tests' }

export default function Page() {
  return <LabsHomeScreen />
}
