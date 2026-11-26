import type { Metadata } from 'next'
import { PlansScreen } from '@/features/membership/PlansScreen'

export const metadata: Metadata = { title: 'Subscription plans' }

export default function Page() {
  return <PlansScreen />
}
