import type { Metadata } from 'next'
import { Suspense } from 'react'
import { PatientReportsScreen } from '@/features/patient-portal/ReportsScreen'

export const metadata: Metadata = { title: 'Lab reports' }

export default function Page() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-card bg-white shadow-tile" />}>
      <PatientReportsScreen />
    </Suspense>
  )
}
