import type { Metadata } from 'next'
import { ComplianceScreen } from '@/features/pharmacy-portal/compliance/ComplianceScreen'

export const metadata: Metadata = { title: 'Compliance' }

export default function Page() {
  return <ComplianceScreen />
}
