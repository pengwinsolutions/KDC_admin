import type { Metadata } from 'next'
import { CheckoutScreen } from '@/features/patient-portal/pharmacy/CheckoutScreen'

export const metadata: Metadata = { title: 'Checkout' }

export default function Page() {
  return <CheckoutScreen />
}
