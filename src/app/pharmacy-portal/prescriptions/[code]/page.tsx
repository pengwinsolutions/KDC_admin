import type { Metadata } from 'next'
import { Suspense } from 'react'
import { shellParams } from '@/lib/static-params'
import { ClientPage } from './client-page'

export const metadata: Metadata = { title: 'Prescription' }

export const generateStaticParams = shellParams('code')

/** Rendered in the browser: the route comes from the address (see client-page.tsx). */
export default function Page() {
  return (
    <Suspense>
      <ClientPage />
    </Suspense>
  )
}
