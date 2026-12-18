import type { Metadata } from 'next'
import { Suspense } from 'react'
import { HospitalConsultationsScreen } from '@/features/hospital/HospitalConsultationsScreen'

export const metadata: Metadata = { title: 'Joined late' }

export default function Page() {
  return (
    <Suspense>
      <HospitalConsultationsScreen view="late" />
    </Suspense>
  )
}
