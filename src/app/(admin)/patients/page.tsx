import type { Metadata } from 'next'
import { Suspense } from 'react'
import { PatientsScreen } from '@/features/patients/PatientsScreen'

export const metadata: Metadata = { title: 'Patients' }

/** State is in the URL: ?view=&q=&sort=&page= and the filters. useSearchParams needs the Suspense boundary. */
export default function Page() {
  return (
    <Suspense>
      <PatientsScreen />
    </Suspense>
  )
}
