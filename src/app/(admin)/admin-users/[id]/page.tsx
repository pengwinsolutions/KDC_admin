import type { Metadata } from 'next'
import { Suspense } from 'react'
import { AdminUserScreen } from '@/features/admin-users/AdminUserScreen'

export const metadata: Metadata = { title: 'Admin user' }

/** ?tab=access opens the access matrix (useSearchParams needs the Suspense boundary). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <Suspense>
      <AdminUserScreen id={decodeURIComponent(id)} />
    </Suspense>
  )
}
