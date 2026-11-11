import type { Metadata } from 'next'
import { PharmacyScreen } from '@/features/pharmacy/PharmacyScreen'

export const metadata: Metadata = { title: 'Pharmacy' }

export default function Page() {
  return <PharmacyScreen />
}
