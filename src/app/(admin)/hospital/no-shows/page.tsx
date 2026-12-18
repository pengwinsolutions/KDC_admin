import type { Metadata } from 'next'
import { Suspense } from 'react'
import { HospitalConsultationsScreen } from '@/features/hospital/HospitalConsultationsScreen'

export const metadata: Metadata = { title: 'Patient didn’t come' }

export default function Page() {
  return (
    <Suspense>
      <HospitalConsultationsScreen view="no_show" />
    </Suspense>
  )
}
