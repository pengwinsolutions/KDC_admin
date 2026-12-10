'use client'
import Link from 'next/link'
import { useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { portalOfPath, type PortalKind } from '@/lib/portal'

/** The tab title each portal's own pages use (their layout title templates). */
const TAB: Record<PortalKind, string> = { admin: 'KDC+ Admin', pharmacy: 'KDC+ Pharmacy', patient: 'My KDC+' }

/**
 * An unknown address. The root page has no portal frame, so the tab title follows the
 * portal the address belongs to (a missing /pharmacy-portal/… page isn't "KDC+ Admin").
 */
export default function NotFound() {
  // The browser's address, not the router's: a static export serves this page as 404.html for any path.
  useEffect(() => {
    document.title = `Page not found · ${TAB[portalOfPath(window.location.pathname)]}`
  }, [])
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <p className="tnum font-display text-title-xl text-ink-900">404</p>
        <p className="mt-1 text-ink-500">This page doesn’t exist.</p>
        <Button asChild className="mt-4">
          <Link href="/">Back to my home page</Link>
        </Button>
      </div>
    </main>
  )
}
