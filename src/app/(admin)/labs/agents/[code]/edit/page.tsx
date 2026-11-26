import type { Metadata } from 'next'
import { EditAgentScreen } from '@/features/labs/AgentFormScreen'

export const metadata: Metadata = { title: 'Edit field agent' }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <EditAgentScreen code={decodeURIComponent(code)} />
}
