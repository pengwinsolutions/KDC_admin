import type { Metadata } from 'next'
import { PatientDetailScreen } from '@/features/patients/PatientDetailScreen'

export const metadata: Metadata = { title: 'Patient' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <PatientDetailScreen id={id} />
}
