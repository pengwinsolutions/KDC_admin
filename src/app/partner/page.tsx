'use client'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

/** /partner on its own goes to the portal, as scripts/serve.mjs redirects it in production (the portal sends signed-out users to /partner/login). */
export default function Page() {
  const router = useRouter()
  useEffect(() => router.replace('/pharmacy-portal'), [router])
  return null
}
