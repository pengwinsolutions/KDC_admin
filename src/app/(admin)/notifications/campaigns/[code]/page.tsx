import type { Metadata } from 'next'
import { Suspense } from 'react'
import { CampaignDetailScreen } from '@/features/notifications/CampaignDetailScreen'

export const metadata: Metadata = { title: 'Campaign' }

/** ?tab=overview|delivery|activity keeps the open tab in the URL. */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return (
    <Suspense>
      <CampaignDetailScreen code={decodeURIComponent(code)} />
    </Suspense>
  )
}
