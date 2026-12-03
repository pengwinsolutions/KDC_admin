'use client'
import { useRouteParams } from '@/lib/static-route'
import { RecallScreen } from '@/features/pharmacy-portal/recalls/RecallScreen'

/** The KDC+ Store's part of a recall: its batches, flagged orders, acknowledgement. */
export function ClientPage() {
  const { code } = useRouteParams('/pharmacy/store/recalls/[code]')
  return <RecallScreen code={code} />
}
