import type { Metadata } from 'next'
import { PharmacyReceiptScreen } from '@/features/pharmacy-portal/ReceiptScreen'

export const metadata: Metadata = { title: 'New receipt' }

export default function Page() {
  return <PharmacyReceiptScreen />
}
