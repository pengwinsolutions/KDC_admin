import type { Metadata } from 'next'
import { Suspense } from 'react'
import { CampaignsScreen } from '@/features/notifications/CampaignsScreen'

export const metadata: Metadata = { title: 'Campaigns' }

/** ?status=&channel=&audience=&q=&page= keep the list in the URL (useSearchParams needs the Suspense boundary). */
export default function Page() {
  return (
    <Suspense>
      <CampaignsScreen />
    </Suspense>
  )
}
