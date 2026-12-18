import type { Metadata } from 'next'
import { HospitalTeamScreen } from '@/features/hospital/HospitalTeamScreen'

export const metadata: Metadata = { title: 'Hospital employees' }

export default function Page() {
  return <HospitalTeamScreen show="employees" />
}
