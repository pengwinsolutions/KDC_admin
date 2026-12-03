'use client'
import { useRouteParams } from '@/lib/static-route'
import { Suspense } from 'react'
import { LIVE } from '@/lib/api/config'
import { PartnerScreen } from '@/features/labs/PartnerScreen'
import { NeedsServer } from '@/features/labs/shared'

/** `?tab=prices|signatories|areas|capacity` opens a tab. */
export function ClientPage() {
  const { code } = useRouteParams('/labs/partners/[code]')
  if (!LIVE) return <NeedsServer what="Partner lab set-up" />
  return (
    <Suspense>
      <PartnerScreen code={decodeURIComponent(code)} />
    </Suspense>
  )
}
