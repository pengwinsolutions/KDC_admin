import type { Metadata } from 'next'
import { RecallScreen } from '@/features/pharmacy-portal/recalls/RecallScreen'

export const metadata: Metadata = { title: 'Recall' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <RecallScreen code={code} />
}
