import type { Metadata } from 'next'
import { Suspense } from 'react'
import { AgentsScreen } from '@/features/labs/AgentsScreen'

export const metadata: Metadata = { title: 'Field & delivery agents' }

/** State is in the URL: ?view=&q=&sort=&page= and the filters. useSearchParams needs the Suspense boundary. Demo mode uses the demo pool. */
export default function Page() {
  return (
    <Suspense>
      <AgentsScreen />
    </Suspense>
  )
}
