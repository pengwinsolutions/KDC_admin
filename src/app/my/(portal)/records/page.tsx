import type { Metadata } from 'next'
import { Suspense } from 'react'
import { RecordsScreen } from '@/features/patient-portal/account/RecordsScreen'
import { CardSkeleton } from '@/features/patient-portal/ui/premium'

export const metadata: Metadata = { title: 'Health records' }

export default function Page() {
  return (
    <Suspense fallback={<CardSkeleton rows={5} />}>
      <RecordsScreen />
    </Suspense>
  )
}
