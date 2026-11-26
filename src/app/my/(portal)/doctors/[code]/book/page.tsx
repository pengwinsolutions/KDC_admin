import type { Metadata } from 'next'
import { Suspense } from 'react'
import { BookingScreen } from '@/features/patient-portal/consult/BookingScreen'

export const metadata: Metadata = { title: 'Book consultation' }

/** The step, mode, date and slot live in the URL; useSearchParams needs the Suspense boundary. */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return (
    <Suspense>
      <BookingScreen code={code} />
    </Suspense>
  )
}
