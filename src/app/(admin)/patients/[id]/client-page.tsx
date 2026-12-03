'use client'
import { useRouteParams } from '@/lib/static-route'
import { Suspense } from 'react'
import { PatientDetailScreen } from '@/features/patients/PatientDetailScreen'

/** ?tab= keeps the open tab in the URL (useSearchParams needs the Suspense boundary). */
export function ClientPage() {
  const { id } = useRouteParams('/patients/[id]')
  return (
    <Suspense>
      <PatientDetailScreen id={id} />
    </Suspense>
  )
}
