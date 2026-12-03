import type { Metadata } from 'next'
import { Suspense } from 'react'
import { shellParams } from '@/lib/static-params'
import { ClientPage } from './client-page'

export const metadata: Metadata = { title: { absolute: 'Legal · KDC+' } }

export const generateStaticParams = shellParams('slug')

/** Rendered in the browser: the route and query come from the address (see client-page.tsx). */
export default function Page() {
  return (
    <Suspense>
      <ClientPage />
    </Suspense>
  )
}
