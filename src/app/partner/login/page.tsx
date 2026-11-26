import type { Metadata } from 'next'
import { Suspense } from 'react'
import { PartnerLoginScreen } from '@/features/auth/LoginScreen'

export const metadata: Metadata = { title: { absolute: 'Sign in · KDC+' }, description: 'Pharmacy partners sign in on the KDC+ sign-in page.' }

export default function PartnerLoginPage() {
  return (
    <Suspense>
      <PartnerLoginScreen />
    </Suspense>
  )
}
