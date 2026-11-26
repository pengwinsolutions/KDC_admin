import type { Metadata } from 'next'
import { Suspense } from 'react'
import { LIVE } from '@/lib/api/config'
import { AnalyticsScreen } from '@/features/labs/AnalyticsScreen'
import { NeedsServer } from '@/features/labs/shared'

export const metadata: Metadata = { title: 'Lab analytics' }

/** `?from=&to=` (YYYY-MM-DD) and `?lab=<code>`. */
export default function Page() {
  if (!LIVE) return <NeedsServer what="Lab analytics" />
  return (
    <Suspense>
      <AnalyticsScreen />
    </Suspense>
  )
}
