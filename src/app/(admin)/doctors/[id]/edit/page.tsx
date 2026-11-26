import type { Metadata } from 'next'
import { EditDoctorScreen } from '@/features/doctors/DoctorFormScreen'

export const metadata: Metadata = { title: 'Edit doctor' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <EditDoctorScreen id={id} />
}
