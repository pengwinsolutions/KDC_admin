import type { Metadata } from 'next'
import { Suspense } from 'react'
import { BookTestsScreen } from '@/features/patient-portal/labs/BookTestsScreen'

export const metadata: Metadata = { title: 'Book lab tests' }

export default function Page() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-card bg-white shadow-tile" />}>
      <BookTestsScreen />
    </Suspense>
  )
}
