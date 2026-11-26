import type { Metadata } from 'next'
import { ConsultCompleteScreen } from '@/features/patient-portal/consult/ConsultCompleteScreen'

export const metadata: Metadata = { title: 'Consultation completed' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <ConsultCompleteScreen code={code} />
}
