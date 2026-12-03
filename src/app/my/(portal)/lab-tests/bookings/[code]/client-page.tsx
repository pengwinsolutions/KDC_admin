'use client'
import { useRouteParams } from '@/lib/static-route'
import { Suspense } from 'react'
import { LabBookingScreen } from '@/features/patient-portal/labs/LabBookingScreen'

export function ClientPage() {
  const { code } = useRouteParams('/my/lab-tests/bookings/[code]')
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-card bg-white shadow-tile" />}>
      <LabBookingScreen code={code} />
    </Suspense>
  )
}
