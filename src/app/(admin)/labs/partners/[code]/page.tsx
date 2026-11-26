import type { Metadata } from 'next'
import { Suspense } from 'react'
import { LIVE } from '@/lib/api/config'
import { PartnerScreen } from '@/features/labs/PartnerScreen'
import { NeedsServer } from '@/features/labs/shared'

export const metadata: Metadata = { title: 'Partner lab' }

/** `?tab=prices|signatories|areas|capacity` opens a tab. */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  if (!LIVE) return <NeedsServer what="Partner lab set-up" />
  return (
    <Suspense>
      <PartnerScreen code={decodeURIComponent(code)} />
    </Suspense>
  )
}
