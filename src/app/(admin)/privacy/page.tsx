import type { Metadata } from 'next'
import { Suspense } from 'react'
import { PrivacyScreen } from '@/features/privacy/PrivacyScreen'

export const metadata: Metadata = { title: 'Privacy & compliance' }

// The screen reads ?tab= (useSearchParams), which needs a Suspense boundary.
export default function Page() {
  return (
    <Suspense>
      <PrivacyScreen />
    </Suspense>
  )
}
