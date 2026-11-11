import type { Metadata } from 'next'
import { ApplicationReviewScreen } from '@/features/verification/ApplicationReviewScreen'

export const metadata: Metadata = { title: 'Application review' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <ApplicationReviewScreen id={id} />
}
