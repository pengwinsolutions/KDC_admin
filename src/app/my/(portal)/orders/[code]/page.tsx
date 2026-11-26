import type { Metadata } from 'next'
import { PatientOrderDetailScreen } from '@/features/patient-portal/OrderDetailScreen'

export const metadata: Metadata = { title: 'Track order' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <PatientOrderDetailScreen code={code} />
}
