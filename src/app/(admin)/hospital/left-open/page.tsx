import type { Metadata } from 'next'
import { Suspense } from 'react'
import { HospitalConsultationsScreen } from '@/features/hospital/HospitalConsultationsScreen'

export const metadata: Metadata = { title: 'Left open' }

export default function Page() {
  return (
    <Suspense>
      <HospitalConsultationsScreen view="unclosed" />
    </Suspense>
  )
}
