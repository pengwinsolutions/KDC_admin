import type { Metadata } from 'next'
import { Suspense } from 'react'
import { MedicalScreen } from '@/features/patient-portal/account/MedicalScreen'
import { CardSkeleton } from '@/features/patient-portal/ui/premium'

export const metadata: Metadata = { title: 'Medical information' }

export default function Page() {
  return (
    <Suspense fallback={<CardSkeleton rows={5} />}>
      <MedicalScreen />
    </Suspense>
  )
}
