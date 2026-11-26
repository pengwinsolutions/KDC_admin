import type { Metadata } from 'next'
import { PurchasingReportsScreen } from '@/features/pharmacy-portal/purchasing/PurchasingReportsScreen'

export const metadata: Metadata = { title: 'Purchasing reports' }

export default function Page() {
  return <PurchasingReportsScreen />
}
