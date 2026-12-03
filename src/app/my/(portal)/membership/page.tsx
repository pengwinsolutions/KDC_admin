'use client'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect } from 'react'

/** KDC+ Plus moved to /my/subscription; old links (and their ?view=…) still land there. The server redirects first (scripts/serve.mjs). */
function Redirect() {
  const router = useRouter()
  const search = useSearchParams().toString()
  useEffect(() => router.replace(`/my/subscription${search ? `?${search}` : ''}`), [router, search])
  return null
}

export default function Page() {
  return (
    <Suspense>
      <Redirect />
    </Suspense>
  )
}
