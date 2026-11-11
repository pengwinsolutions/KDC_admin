import type { Metadata } from 'next'
import { VerificationQueueScreen } from '@/features/verification/VerificationQueueScreen'

export const metadata: Metadata = { title: 'Verification queue' }

export default function Page() {
  return <VerificationQueueScreen />
}
