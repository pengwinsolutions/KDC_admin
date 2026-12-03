'use client'
import { useRouteParams } from '@/lib/static-route'
import { Suspense } from 'react'
import { BookingScreen } from '@/features/patient-portal/consult/BookingScreen'

/** The step, mode, date and slot live in the URL; useSearchParams needs the Suspense boundary. */
export function ClientPage() {
  const { code } = useRouteParams('/my/doctors/[code]/book')
  return (
    <Suspense>
      <BookingScreen code={code} />
    </Suspense>
  )
}
