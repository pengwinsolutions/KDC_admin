import type { Metadata } from 'next'
import { Suspense } from 'react'
import { InviteScreen } from '@/features/auth/InviteScreen'

// The address carries the invitation token until the page moves it out: never send it on as a Referer.
export const metadata: Metadata = { title: { absolute: 'Your invitation · KDC+ Partner portal' }, referrer: 'no-referrer' }

export default function PartnerInvitePage() {
  return (
    <Suspense>
      <InviteScreen />
    </Suspense>
  )
}
