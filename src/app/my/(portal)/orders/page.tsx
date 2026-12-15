import type { Metadata } from 'next'
import { Suspense } from 'react'
import { CardSkeleton } from '@/features/patient-portal/ui/premium'
import { PatientOrdersScreen } from '@/features/patient-portal/OrdersScreen'

export const metadata: Metadata = { title: 'Orders' }

export default function Page() {
  return (
    <Suspense fallback={<CardSkeleton rows={4} />}>
      <PatientOrdersScreen />
    </Suspense>
  )
}
