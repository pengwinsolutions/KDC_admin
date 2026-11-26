import type { Metadata } from 'next'
import { DoctorProfileScreen } from '@/features/patient-portal/consult/DoctorProfileScreen'

export const metadata: Metadata = { title: 'Doctor profile' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <DoctorProfileScreen code={code} />
}
