'use client'
import { useRouteParams } from '@/lib/static-route'
import { ApplicationReviewScreen } from '@/features/verification/ApplicationReviewScreen'

export function ClientPage() {
  const { id } = useRouteParams('/doctors/verification/[id]')
  return <ApplicationReviewScreen id={id} />
}
