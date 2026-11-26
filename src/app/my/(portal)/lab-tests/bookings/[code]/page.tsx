import type { Metadata } from 'next'
import { Suspense } from 'react'
import { LabBookingScreen } from '@/features/patient-portal/labs/LabBookingScreen'

export const metadata: Metadata = { title: 'Track booking' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-card bg-white shadow-tile" />}>
      <LabBookingScreen code={code} />
    </Suspense>
  )
}
