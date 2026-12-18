import type { Metadata } from 'next'
import { HospitalTeamScreen } from '@/features/hospital/HospitalTeamScreen'

export const metadata: Metadata = { title: 'Hospital roles' }

export default function Page() {
  return <HospitalTeamScreen show="roles" />
}
