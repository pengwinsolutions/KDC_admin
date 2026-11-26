import type { Metadata } from 'next'
import { RecallScreen } from '@/features/pharmacy-portal/recalls/RecallScreen'

export const metadata: Metadata = { title: 'Store recall' }

/** The KDC+ Store's part of a recall: its batches, flagged orders, acknowledgement. */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <RecallScreen code={code} />
}
