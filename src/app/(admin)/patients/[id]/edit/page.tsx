import type { Metadata } from 'next'
import { EditPatientScreen } from '@/features/patients/PatientFormScreen'

export const metadata: Metadata = { title: 'Edit patient' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <EditPatientScreen id={id} />
}
