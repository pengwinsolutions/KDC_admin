import type { Metadata } from 'next'
import { PatientPrescriptionDetailScreen } from '@/features/patient-portal/PrescriptionDetailScreen'

export const metadata: Metadata = { title: 'Prescription' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <PatientPrescriptionDetailScreen code={code} />
}
