import type { Metadata } from 'next'
import { HospitalPaymentsScreen } from '@/features/hospital/HospitalPaymentsScreen'

export const metadata: Metadata = { title: 'Payments' }

export default function Page() {
  return <HospitalPaymentsScreen />
}
