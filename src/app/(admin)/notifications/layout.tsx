import { NotificationsNav } from '@/features/notifications/shared'

/** Notifications: Inbox · Campaigns · Templates · Delivery log (tabs follow notifications.view). */
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <NotificationsNav />
      {children}
    </>
  )
}
