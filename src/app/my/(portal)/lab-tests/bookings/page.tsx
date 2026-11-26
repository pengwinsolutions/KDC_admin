import type { Metadata } from 'next'
import { Suspense } from 'react'
import { LabBookingsScreen } from '@/features/patient-portal/labs/LabBookingsScreen'

export const metadata: Metadata = { title: 'My lab bookings' }

export default function Page() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-card bg-white shadow-tile" />}>
      <LabBookingsScreen />
    </Suspense>
  )
}
