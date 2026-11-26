import type { Metadata } from 'next'
import { CampaignComposerScreen } from '@/features/notifications/CampaignComposerScreen'

export const metadata: Metadata = { title: 'Edit campaign' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <CampaignComposerScreen code={decodeURIComponent(code)} />
}
