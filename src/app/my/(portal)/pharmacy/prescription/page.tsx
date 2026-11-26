import type { Metadata } from 'next'
import { PrescriptionScreen } from '@/features/patient-portal/pharmacy/PrescriptionScreen'

export const metadata: Metadata = { title: 'Upload prescription' }

export default function Page() {
  return <PrescriptionScreen />
}
