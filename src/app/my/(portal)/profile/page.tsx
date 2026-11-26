import type { Metadata } from 'next'
import { Suspense } from 'react'
import { PatientProfileScreen } from '@/features/patient-portal/ProfileScreen'
import { CardSkeleton } from '@/features/patient-portal/ui/premium'

export const metadata: Metadata = { title: 'Profile & family' }

export default function Page() {
  return (
    <Suspense fallback={<CardSkeleton rows={4} />}>
      <PatientProfileScreen />
    </Suspense>
  )
}
