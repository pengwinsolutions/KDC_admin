import type { Metadata } from 'next'
import { PharmacyTeamScreen } from '@/features/pharmacy/PharmacyTeamScreen'

export const metadata: Metadata = { title: 'Pharmacy employees' }

export default function Page() {
  return <PharmacyTeamScreen />
}
