import type { Metadata } from 'next'
import { Suspense } from 'react'
import { PatientAuthScreen } from '@/features/auth/PatientAuthScreen'

export const metadata: Metadata = { title: { absolute: 'Sign in or create an account · My KDC+' } }

export default function PatientLoginPage() {
  return (
    <Suspense>
      <PatientAuthScreen />
    </Suspense>
  )
}
