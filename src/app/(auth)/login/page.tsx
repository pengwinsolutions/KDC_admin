import type { Metadata } from 'next'
import { Suspense } from 'react'
import { LoginScreen } from '@/features/auth/LoginScreen'

export const metadata: Metadata = { title: { absolute: 'Sign in · KDC+' } }

export default function LoginPage() {
  return (
    <Suspense>
      <LoginScreen />
    </Suspense>
  )
}
