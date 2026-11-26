import type { Metadata } from 'next'
import { Suspense } from 'react'
import { CardSkeleton } from '@/features/patient-portal/ui/premium'
import { WelcomeScreen } from '@/features/patient-portal/account/WelcomeScreen'

export const metadata: Metadata = { title: 'Complete your profile' }

export default function Page() {
  return (
    <Suspense fallback={<CardSkeleton rows={6} className="mx-auto max-w-2xl" />}>
      <WelcomeScreen />
    </Suspense>
  )
}
