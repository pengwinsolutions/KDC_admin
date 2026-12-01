import type { Metadata } from 'next'
import { BankAccountsScreen } from '@/features/finance-ops/BankAccountsScreen'

export const metadata: Metadata = { title: 'Doctor bank accounts' }

export default function Page() {
  return <BankAccountsScreen />
}
