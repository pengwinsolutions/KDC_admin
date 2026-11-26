import type { Metadata } from 'next'
import { Suspense } from 'react'
import { LIVE } from '@/lib/api/config'
import { LabsScreen } from '@/features/labs/LabsScreen'
import { OperationsScreen } from '@/features/labs/OperationsScreen'

export const metadata: Metadata = { title: 'Labs' }

/**
 * Live: the operations queues (state in the URL: ?queue=&q=&status=&method=&lab=&agent=&date=&page=,
 * and ?open=<booking code> for the detail sheet). Demo: the earlier labs and bookings screen.
 * useSearchParams needs the Suspense boundary.
 */
export default function Page() {
  if (!LIVE) return <LabsScreen />
  return (
    <Suspense>
      <OperationsScreen />
    </Suspense>
  )
}
