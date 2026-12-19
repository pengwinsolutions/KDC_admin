import { Suspense } from 'react'
import type { Metadata } from 'next'
import { InviteAdminScreen } from '@/features/admin-users/InviteAdminScreen'

export const metadata: Metadata = { title: 'Create user' }

/** ?role= starts with that role chosen (useSearchParams needs the Suspense boundary). */
export default function Page() {
  return (
    <Suspense>
      <InviteAdminScreen />
    </Suspense>
  )
}
