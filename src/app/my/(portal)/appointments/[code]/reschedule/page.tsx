import type { Metadata } from 'next'
import { RescheduleScreen } from '@/features/patient-portal/consult/RescheduleScreen'

export const metadata: Metadata = { title: 'Reschedule' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <RescheduleScreen code={code} />
}
