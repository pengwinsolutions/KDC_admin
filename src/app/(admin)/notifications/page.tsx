import type { Metadata } from 'next'
import { Suspense } from 'react'
import { NotificationsScreen } from '@/features/notifications/NotificationsScreen'

export const metadata: Metadata = { title: 'Notifications' }

/** The admin's own inbox. ?q=&kind=&category=&read=&page= keep the view in the URL (useSearchParams needs the Suspense boundary). */
export default function Page() {
  return (
    <Suspense>
      <NotificationsScreen />
    </Suspense>
  )
}
