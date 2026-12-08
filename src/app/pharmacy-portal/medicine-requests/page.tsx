import type { Metadata } from 'next'
import { MedicineRequestsScreen } from '@/features/pharmacy-portal/MedicineRequestsScreen'

export const metadata: Metadata = { title: 'Medicine requests' }

export default function Page() {
  return <MedicineRequestsScreen />
}
