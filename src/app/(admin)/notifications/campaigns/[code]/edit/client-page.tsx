'use client'
import { useRouteParams } from '@/lib/static-route'
import { CampaignComposerScreen } from '@/features/notifications/CampaignComposerScreen'

export function ClientPage() {
  const { code } = useRouteParams('/notifications/campaigns/[code]/edit')
  return <CampaignComposerScreen code={decodeURIComponent(code)} />
}
