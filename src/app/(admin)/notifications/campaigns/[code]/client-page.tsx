'use client'
import { useRouteParams } from '@/lib/static-route'
import { Suspense } from 'react'
import { CampaignDetailScreen } from '@/features/notifications/CampaignDetailScreen'

/** ?tab=overview|delivery|activity keeps the open tab in the URL. */
export function ClientPage() {
  const { code } = useRouteParams('/notifications/campaigns/[code]')
  return (
    <Suspense>
      <CampaignDetailScreen code={decodeURIComponent(code)} />
    </Suspense>
  )
}
