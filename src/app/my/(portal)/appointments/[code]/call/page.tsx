import type { Metadata } from 'next'
import { ConsultRoomScreen } from '@/features/patient-portal/consult/ConsultRoomScreen'

export const metadata: Metadata = { title: 'Waiting room' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <ConsultRoomScreen code={code} />
}
