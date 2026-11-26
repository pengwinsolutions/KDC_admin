import type { Metadata } from 'next'
import { Suspense } from 'react'
import { PatientAppointmentsScreen } from '@/features/patient-portal/AppointmentsScreen'

export const metadata: Metadata = { title: 'Appointments' }

/** The tab is in the URL (?tab=); useSearchParams needs the Suspense boundary. */
export default function Page() {
  return (
    <Suspense>
      <PatientAppointmentsScreen />
    </Suspense>
  )
}
