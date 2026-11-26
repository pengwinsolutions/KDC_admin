import type { Metadata } from 'next'
import { PharmacyStaffScreen } from '@/features/pharmacy-portal/StaffScreen'

export const metadata: Metadata = { title: 'Staff' }

export default function Page() {
  return <PharmacyStaffScreen />
}
