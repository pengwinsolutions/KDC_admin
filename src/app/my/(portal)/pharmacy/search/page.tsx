import type { Metadata } from 'next'
import { Suspense } from 'react'
import { MedicineSearchScreen } from '@/features/patient-portal/pharmacy/MedicineSearchScreen'

export const metadata: Metadata = { title: 'Search medicines' }

/** State is in the URL: ?q=&category=&filter= (useSearchParams needs the Suspense boundary). */
export default function Page() {
  return (
    <Suspense>
      <MedicineSearchScreen />
    </Suspense>
  )
}
