import type { Metadata } from 'next'
import { CartScreen } from '@/features/patient-portal/pharmacy/CartScreen'

export const metadata: Metadata = { title: 'Cart' }

export default function Page() {
  return <CartScreen />
}
