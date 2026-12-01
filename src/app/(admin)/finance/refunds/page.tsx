import type { Metadata } from 'next'
import { RefundsScreen } from '@/features/finance-ops/RefundsScreen'

export const metadata: Metadata = { title: 'Refunds' }

export default function Page() {
  return <RefundsScreen />
}
