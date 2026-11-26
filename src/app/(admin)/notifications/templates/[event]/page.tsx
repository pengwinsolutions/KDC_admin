import type { Metadata } from 'next'
import { Suspense } from 'react'
import { TemplateEditorScreen } from '@/features/notifications/TemplateEditorScreen'

export const metadata: Metadata = { title: 'Edit template' }

/** ?channel= keeps the open channel in the URL. */
export default async function Page({ params }: { params: Promise<{ event: string }> }) {
  const { event } = await params
  return (
    <Suspense>
      <TemplateEditorScreen event={decodeURIComponent(event)} />
    </Suspense>
  )
}
