import type { Metadata } from 'next'
import { CashScreen } from '@/features/pharmacy-portal/CashScreen'

export const metadata: Metadata = { title: 'Cash hand-in' }

export default function Page() {
  return <CashScreen />
}
