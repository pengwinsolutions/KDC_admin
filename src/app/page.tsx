'use client'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

/** The sign-in screen sends each signed-in account to its own portal. The server redirects first (scripts/serve.mjs). */
export default function Home() {
  const router = useRouter()
  useEffect(() => router.replace('/login'), [router])
  return null
}
