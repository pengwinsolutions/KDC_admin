import type { Metadata } from 'next'
import { HospitalAuditScreen } from '@/features/hospital/HospitalAuditScreen'

export const metadata: Metadata = { title: 'Working hours' }

export default function Page() {
  return <HospitalAuditScreen />
}
