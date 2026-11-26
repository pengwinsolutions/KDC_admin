import type { Metadata } from 'next'
import { MembershipScreen } from '@/features/membership/MembershipScreen'

export const metadata: Metadata = { title: 'KDC+ Plus subscribers' }

export default function Page() {
  return <MembershipScreen />
}
