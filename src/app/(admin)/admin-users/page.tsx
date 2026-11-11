import type { Metadata } from 'next'
import { AdminUsersScreen } from '@/features/admin-users/AdminUsersScreen'

export const metadata: Metadata = { title: 'Admin users & roles' }

export default function Page() {
  return <AdminUsersScreen />
}
