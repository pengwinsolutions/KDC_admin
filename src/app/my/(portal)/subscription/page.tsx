import type { Metadata } from 'next'
import { Suspense } from 'react'
import { MembershipScreen } from '@/features/patient-portal/account/MembershipScreen'
import { CardSkeleton } from '@/features/patient-portal/ui/premium'

export const metadata: Metadata = { title: 'KDC+ Plus' }

export default function Page() {
  return (
    <Suspense fallback={<CardSkeleton rows={5} />}>
      <MembershipScreen />
    </Suspense>
  )
}
