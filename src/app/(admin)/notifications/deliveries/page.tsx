import type { Metadata } from 'next'
import { Suspense } from 'react'
import { DeliveriesScreen } from '@/features/notifications/DeliveriesScreen'

export const metadata: Metadata = { title: 'Delivery log' }

export default function Page() {
  return (
    <Suspense>
      <DeliveriesScreen />
    </Suspense>
  )
}
