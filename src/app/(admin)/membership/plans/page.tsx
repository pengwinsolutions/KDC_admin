import type { Metadata } from 'next'
import { PlansScreen } from '@/features/membership/PlansScreen'

export const metadata: Metadata = { title: 'Membership plans' }

export default function Page() {
  return <PlansScreen />
}
