import type { Metadata } from 'next'
import { Suspense } from 'react'
import { HospitalConsultationsScreen } from '@/features/hospital/HospitalConsultationsScreen'

export const metadata: Metadata = { title: 'Cancelled by doctor' }

export default function Page() {
  return (
    <Suspense>
      <HospitalConsultationsScreen view="cancelled" />
    </Suspense>
  )
}
