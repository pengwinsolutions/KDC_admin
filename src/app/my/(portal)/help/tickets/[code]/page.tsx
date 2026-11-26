import type { Metadata } from 'next'
import { TicketScreen } from '@/features/patient-portal/account/TicketScreen'

export const metadata: Metadata = { title: 'Support ticket' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <TicketScreen code={decodeURIComponent(code)} />
}
