'use client'
import { useRouteParams } from '@/lib/static-route'
import { Suspense } from 'react'
import { AdminUserScreen } from '@/features/admin-users/AdminUserScreen'

/** ?tab=access opens the access matrix (useSearchParams needs the Suspense boundary). */
export function ClientPage() {
  const { id } = useRouteParams('/admin-users/[id]')
  return (
    <Suspense>
      <AdminUserScreen id={decodeURIComponent(id)} />
    </Suspense>
  )
}
