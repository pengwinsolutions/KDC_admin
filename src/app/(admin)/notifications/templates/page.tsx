import type { Metadata } from 'next'
import { Suspense } from 'react'
import { TemplatesScreen } from '@/features/notifications/TemplatesScreen'

export const metadata: Metadata = { title: 'Notification templates' }

export default function Page() {
  return (
    <Suspense>
      <TemplatesScreen />
    </Suspense>
  )
}
