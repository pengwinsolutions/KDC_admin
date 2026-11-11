import type { Metadata } from 'next'
import { LabTestsScreen } from '@/features/lab-tests/LabTestsScreen'

export const metadata: Metadata = { title: 'Lab tests' }

export default function Page() {
  return <LabTestsScreen />
}
