import type { Metadata } from 'next'
import { PayoutsScreen } from '@/features/payouts/PayoutsScreen'

export const metadata: Metadata = { title: 'Payouts' }

export default function Page() {
  return <PayoutsScreen />
}
