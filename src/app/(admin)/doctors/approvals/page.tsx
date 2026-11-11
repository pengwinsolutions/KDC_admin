import type { Metadata } from 'next'
import { ApprovalsScreen } from '@/features/verification/ApprovalsScreen'

export const metadata: Metadata = { title: 'Doctor approvals' }

export default function Page() {
  return <ApprovalsScreen />
}
