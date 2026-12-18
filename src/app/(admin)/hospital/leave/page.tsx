import type { Metadata } from 'next'
import { HospitalLeaveScreen } from '@/features/hospital/HospitalLeaveScreen'

export const metadata: Metadata = { title: 'Leave & time off' }

export default function Page() {
  return <HospitalLeaveScreen />
}
