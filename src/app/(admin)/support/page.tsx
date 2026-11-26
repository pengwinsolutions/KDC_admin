import type { Metadata } from 'next'
import { Suspense } from 'react'
import { SupportScreen } from '@/features/support/SupportScreen'

export const metadata: Metadata = { title: 'Support tickets' }

/** ?open=<ticket code> opens a ticket (useSearchParams needs the Suspense boundary). */
export default function Page() {
  return (
    <Suspense>
      <SupportScreen />
    </Suspense>
  )
}
