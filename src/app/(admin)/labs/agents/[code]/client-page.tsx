'use client'
import { useRouteParams } from '@/lib/static-route'
import { Suspense } from 'react'
import { AgentDetailScreen } from '@/features/labs/AgentDetailScreen'

/** ?tab= keeps the open tab in the URL (useSearchParams needs the Suspense boundary). Demo mode uses the demo pool. */
export function ClientPage() {
  const { code } = useRouteParams('/labs/agents/[code]')
  return (
    <Suspense>
      <AgentDetailScreen code={decodeURIComponent(code)} />
    </Suspense>
  )
}
