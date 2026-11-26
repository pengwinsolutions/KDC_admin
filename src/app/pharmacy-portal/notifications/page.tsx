import type { Metadata } from 'next'
import { PharmacyNotificationsScreen } from '@/features/pharmacy-portal/notifications/NotificationsScreen'

export const metadata: Metadata = { title: 'Notifications' }

export default function Page() {
  return <PharmacyNotificationsScreen />
}
