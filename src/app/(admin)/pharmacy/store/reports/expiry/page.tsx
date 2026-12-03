import type { Metadata } from 'next'
import { Suspense } from 'react'
import { ClientPage } from './client-page'

export const metadata: Metadata = { title: 'KDC+ Store expiry report' }

/** Rendered in the browser: the route and query come from the address (see client-page.tsx). */
export default function Page() {
  return (
    <Suspense>
      <ClientPage />
    </Suspense>
  )
}
