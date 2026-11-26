import type { Metadata } from 'next'
import { CampaignComposerScreen } from '@/features/notifications/CampaignComposerScreen'

export const metadata: Metadata = { title: 'New campaign' }

export default function Page() {
  return <CampaignComposerScreen />
}
