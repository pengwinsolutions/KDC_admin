import type { Metadata } from 'next'
import { Suspense } from 'react'
import { PatientLoginScreen } from '@/features/auth/LoginScreen'

export const metadata: Metadata = { title: { absolute: 'Sign in · My KDC+' } }

export default function PatientLoginPage() {
  return (
    <Suspense>
      <PatientLoginScreen />
    </Suspense>
  )
}
