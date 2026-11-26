import type { Metadata } from 'next'
import { InviteAdminScreen } from '@/features/admin-users/InviteAdminScreen'

export const metadata: Metadata = { title: 'Invite admin user' }

export default function Page() {
  return <InviteAdminScreen />
}
