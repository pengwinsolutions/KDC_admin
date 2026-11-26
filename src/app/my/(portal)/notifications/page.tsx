import type { Metadata } from 'next'
import { Suspense } from 'react'
import { NotificationsScreen } from '@/features/patient-portal/account/NotificationsScreen'
import { CardSkeleton } from '@/features/patient-portal/ui/premium'

export const metadata: Metadata = { title: 'Notifications' }

export default function Page() {
  return (
    <Suspense fallback={<CardSkeleton rows={5} />}>
      <NotificationsScreen />
    </Suspense>
  )
}
