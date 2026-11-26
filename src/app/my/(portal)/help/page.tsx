import type { Metadata } from 'next'
import { Suspense } from 'react'
import { HelpScreen } from '@/features/patient-portal/account/HelpScreen'
import { CardSkeleton } from '@/features/patient-portal/ui/premium'

export const metadata: Metadata = { title: 'Help & support' }

export default function Page() {
  return (
    <Suspense fallback={<CardSkeleton rows={5} />}>
      <HelpScreen />
    </Suspense>
  )
}
