import type { Metadata } from 'next'
import { Suspense } from 'react'
import { HospitalConsultationsScreen } from '@/features/hospital/HospitalConsultationsScreen'

export const metadata: Metadata = { title: 'Hospital consultations' }

export default function Page() {
  return (
    <Suspense>
      <HospitalConsultationsScreen />
    </Suspense>
  )
}
