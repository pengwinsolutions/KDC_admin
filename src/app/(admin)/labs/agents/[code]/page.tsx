import type { Metadata } from 'next'
import { Suspense } from 'react'
import { AgentDetailScreen } from '@/features/labs/AgentDetailScreen'

export const metadata: Metadata = { title: 'Field agent' }

/** ?tab= keeps the open tab in the URL (useSearchParams needs the Suspense boundary). Demo mode uses the demo pool. */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return (
    <Suspense>
      <AgentDetailScreen code={decodeURIComponent(code)} />
    </Suspense>
  )
}
