'use client'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useSessionHydrated } from '@/hooks/useHydrated'
import { LIVE } from '@/lib/api/config'
import { errorText } from '@/lib/api/errors'
import { loadReference } from '@/services/live/reference.service'
import { Button } from '@/components/ui/button'
import { can, useSessionStore } from '@/store/session.store'
import { ALL_NAV, activeHref, visibleNav } from './nav'
import { Skeleton } from '@/components/ui/skeleton'
import { GlobalOverlays } from './overlays'
import { Sidebar } from './sidebar'
import { Topbar } from './topbar'

export function AdminShell({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const hydrated = useSessionHydrated()
  const session = useSessionStore((s) => s.session)
  const offline = useSessionStore((s) => s.offline)
  // Live: the vocabularies screens read synchronously (specialties, categories, staff).
  const [reference, setReference] = useState<{ email: string; error: string | null } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (hydrated && !session) router.replace(`/login?next=${encodeURIComponent(pathname)}`)
  }, [hydrated, session, router, pathname])

  useEffect(() => {
    if (!LIVE || !session) return
    let alive = true
    loadReference().then(
      () => alive && setReference({ email: session.email, error: null }),
      (e) => alive && setReference({ email: session.email, error: errorText(e) }),
    )
    return () => {
      alive = false
    }
  }, [session, attempt])

  // Live: a page this admin's role can't open. The dashboard sends them to their first screen instead.
  const page = ALL_NAV.find((n) => n.href === activeHref(pathname))
  const blocked = LIVE && Boolean(session) && Boolean(page?.perm) && !can(page!.perm!)
  const home = visibleNav()[0]?.items[0]?.href
  useEffect(() => {
    if (blocked && pathname === '/dashboard' && home && home !== '/dashboard') router.replace(home)
  }, [blocked, pathname, home, router])

  const referenceReady = !LIVE || (reference?.email === session?.email && !reference?.error)
  if (LIVE && session && reference?.email === session.email && reference.error) {
    return (
      <div className="grid h-dvh place-items-center p-6 text-center">
        <div>
          <p className="text-body text-ink-700">{reference.error}</p>
          <Button className="mt-4" onClick={() => setAttempt((a) => a + 1)}>Try again</Button>
        </div>
      </div>
    )
  }

  if (LIVE && !hydrated && offline) {
    return (
      <div className="grid h-dvh place-items-center p-6 text-center" role="alert">
        <div>
          <p className="font-medium text-ink-700">Can’t reach the KDC+ server</p>
          <p className="mt-1 text-body-sm text-ink-500">You’re still signed in. Trying again every few seconds…</p>
        </div>
      </div>
    )
  }

  if (!hydrated || !session || !referenceReady) {
    return (
      <div className="grid h-dvh place-items-center" aria-busy>
        <Skeleton className="h-3 w-40" />
      </div>
    )
  }

  return (
    <div className="flex min-h-dvh">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="mx-auto w-full max-w-[1600px] flex-1 p-3 sm:p-4 lg:p-6">
          {blocked ? (
            <div className="grid min-h-[50vh] place-items-center text-center">
              <div>
                <p className="font-display text-title text-ink-900">You don’t have access to {page?.label ?? 'this page'}</p>
                <p className="mt-1 text-body-sm text-ink-500">Ask an administrator to add it to your role.</p>
              </div>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
      <GlobalOverlays />
    </div>
  )
}
