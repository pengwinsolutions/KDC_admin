import type { Metadata } from 'next'
import { Suspense } from 'react'
import { SettingsScreen } from '@/features/settings/SettingsScreen'

export const metadata: Metadata = { title: 'System settings' }

// The screen reads ?tab= (useSearchParams), which needs a Suspense boundary.
export default function Page() {
  return (
    <Suspense>
      <SettingsScreen />
    </Suspense>
  )
}
