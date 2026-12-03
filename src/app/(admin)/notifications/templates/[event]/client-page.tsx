'use client'
import { useRouteParams } from '@/lib/static-route'
import { Suspense } from 'react'
import { TemplateEditorScreen } from '@/features/notifications/TemplateEditorScreen'

/** ?channel= keeps the open channel in the URL. */
export function ClientPage() {
  const { event } = useRouteParams('/notifications/templates/[event]')
  return (
    <Suspense>
      <TemplateEditorScreen event={decodeURIComponent(event)} />
    </Suspense>
  )
}
