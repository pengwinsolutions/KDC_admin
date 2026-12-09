import type { Metadata } from 'next'
import { PrescriptionsInboxScreen } from '@/features/pharmacy-portal/prescriptions/PrescriptionsInboxScreen'

export const metadata: Metadata = { title: 'Prescriptions' }

export default function Page() {
  return <PrescriptionsInboxScreen />
}
