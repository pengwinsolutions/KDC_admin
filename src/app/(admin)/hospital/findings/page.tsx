import type { Metadata } from 'next'
import { Suspense } from 'react'
import { HospitalFindingsScreen } from '@/features/hospital/HospitalFindingsScreen'

export const metadata: Metadata = { title: 'Audit findings' }

export default function Page() {
  return (
    <Suspense>
      <HospitalFindingsScreen />
    </Suspense>
  )
}
