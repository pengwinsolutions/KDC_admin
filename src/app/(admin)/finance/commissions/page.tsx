import type { Metadata } from 'next'
import { CommissionsScreen } from '@/features/commissions/CommissionsScreen'

export const metadata: Metadata = { title: 'Commission management' }

export default function Page() {
  return <CommissionsScreen />
}
