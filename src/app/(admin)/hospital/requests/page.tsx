import type { Metadata } from 'next'
import { Suspense } from 'react'
import { HospitalFindingsScreen } from '@/features/hospital/HospitalFindingsScreen'

export const metadata: Metadata = { title: 'Team requests' }

export default function Page() {
  return (
    <Suspense>
      <HospitalFindingsScreen kind="business" />
    </Suspense>
  )
}
