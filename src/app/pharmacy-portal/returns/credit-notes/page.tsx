import type { Metadata } from 'next'
import { PharmacyCreditNotesScreen } from '@/features/pharmacy-portal/returns/CreditNotesScreen'

export const metadata: Metadata = { title: 'Credit notes' }

export default function Page() {
  return <PharmacyCreditNotesScreen />
}
