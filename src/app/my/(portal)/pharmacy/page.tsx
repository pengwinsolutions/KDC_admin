import type { Metadata } from 'next'
import { Suspense } from 'react'
import { PharmacyHomeScreen } from '@/features/patient-portal/pharmacy/PharmacyHomeScreen'

export const metadata: Metadata = { title: 'Pharmacy' }

/** ?rx=CODE reorders a prescription (useSearchParams needs the Suspense boundary). */
export default function Page() {
  return (
    <Suspense>
      <PharmacyHomeScreen />
    </Suspense>
  )
}
