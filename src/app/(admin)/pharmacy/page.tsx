import { Suspense } from 'react'
import type { Metadata } from 'next'
import { PharmacyScreen } from '@/features/pharmacy/PharmacyScreen'

export const metadata: Metadata = { title: 'Pharmacy' }

// The screen reads ?tab= and ?open= (useSearchParams), which needs a Suspense boundary.
export default function Page() {
  return (
    <Suspense>
      <PharmacyScreen />
    </Suspense>
  )
}
