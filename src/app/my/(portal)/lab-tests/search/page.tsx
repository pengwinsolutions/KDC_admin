import type { Metadata } from 'next'
import { Suspense } from 'react'
import { TestSearchScreen } from '@/features/patient-portal/labs/TestSearchScreen'

export const metadata: Metadata = { title: 'Search tests' }

export default function Page() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-card bg-white shadow-tile" />}>
      <TestSearchScreen />
    </Suspense>
  )
}
