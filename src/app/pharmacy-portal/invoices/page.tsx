import type { Metadata } from 'next'
import { PharmacyInvoicesScreen } from '@/features/pharmacy-portal/InvoicesScreen'

export const metadata: Metadata = { title: 'Invoices' }

export default function Page() {
  return <PharmacyInvoicesScreen />
}
