import type { Metadata } from 'next'
import { Suspense } from 'react'
import { PatientDetailScreen } from '@/features/patients/PatientDetailScreen'

export const metadata: Metadata = { title: 'Patient' }

/** ?tab= keeps the open tab in the URL (useSearchParams needs the Suspense boundary). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <Suspense>
      <PatientDetailScreen id={id} />
    </Suspense>
  )
}
