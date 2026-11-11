import type { Metadata } from 'next'
import { TransactionsScreen } from '@/features/payments/TransactionsScreen'

export const metadata: Metadata = { title: 'Transactions' }

export default function Page() {
  return <TransactionsScreen />
}
