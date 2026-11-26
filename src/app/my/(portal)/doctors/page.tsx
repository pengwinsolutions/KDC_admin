import type { Metadata } from 'next'
import { Suspense } from 'react'
import { DoctorsScreen } from '@/features/patient-portal/consult/DoctorsScreen'

export const metadata: Metadata = { title: 'Book a doctor' }

/** Search and filters live in the URL (?q=&specialty=&mode=…); useSearchParams needs the Suspense boundary. */
export default function Page() {
  return (
    <Suspense>
      <DoctorsScreen />
    </Suspense>
  )
}
