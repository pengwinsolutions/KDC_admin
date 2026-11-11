import type { Metadata } from 'next'
import { DoctorDetailScreen } from '@/features/doctors/DoctorDetailScreen'

export const metadata: Metadata = { title: 'Doctor' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <DoctorDetailScreen id={id} />
}
