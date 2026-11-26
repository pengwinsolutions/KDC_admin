import type { Metadata } from 'next'
import { NewAgentScreen } from '@/features/labs/AgentFormScreen'

export const metadata: Metadata = { title: 'Register field agent' }

export default function Page() {
  return <NewAgentScreen />
}
