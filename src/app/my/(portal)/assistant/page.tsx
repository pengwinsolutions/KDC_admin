import type { Metadata } from 'next'
import { AssistantScreen } from '@/features/patient-portal/account/AssistantScreen'

export const metadata: Metadata = { title: 'KDC+ Assistant' }

export default function Page() {
  return <AssistantScreen />
}
