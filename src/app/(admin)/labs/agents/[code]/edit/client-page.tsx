'use client'
import { useRouteParams } from '@/lib/static-route'
import { EditAgentScreen } from '@/features/labs/AgentFormScreen'

export function ClientPage() {
  const { code } = useRouteParams('/labs/agents/[code]/edit')
  return <EditAgentScreen code={decodeURIComponent(code)} />
}
