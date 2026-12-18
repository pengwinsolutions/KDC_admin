import type { Metadata } from 'next'
import { Suspense } from 'react'
import { HospitalConsultationsScreen } from '@/features/hospital/HospitalConsultationsScreen'

export const metadata: Metadata = { title: 'Very short' }

export default function Page() {
  return (
    <Suspense>
      <HospitalConsultationsScreen view="short" />
    </Suspense>
  )
}
