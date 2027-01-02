'use client'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useSessionHydrated } from '@/hooks/useHydrated'
import { LIVE } from '@/lib/api/config'
import { errorText } from '@/lib/api/errors'
import { loadReference } from '@/services/live/reference.service'
import { Button } from '@/components/ui/button'
import { loginUrl } from '@/lib/portal'
import { kindOf, ownTeamPage, useSessionStore } from '@/store/session.store'
import { MustChangePassword } from './portal-shell'
import { WrongPortal } from './wrong-portal'
import { ALL_NAV, activeHref, mayOpen, visibleNav } from './nav'
import { Skeleton } from '@/components/ui/skeleton'
import { NoAccess } from './no-access'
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

  // Pharmacy partners and patients have their own portals.
  const foreign = Boolean(session) && kindOf(session) !== 'admin'

  // Signed out: to the Admin console's sign-in (the proxy usually did that already). Other portals' accounts see WrongPortal below.
  useEffect(() => {
    if (hydrated && !session) router.replace(loginUrl('admin', pathname + window.location.search)) // keep the page's filters
  }, [hydrated, session, router, pathname])

  useEffect(() => {
    if (!LIVE || !session || kindOf(session) !== 'admin' || session.mustChangePassword) return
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
  const blocked = LIVE && Boolean(session) && Boolean(page) && !mayOpen(page!)
  const home = visibleNav()[0]?.items[0]?.href
  useEffect(() => {
    // Admin users & roles, for a Pharmacy Admin or a hospital's main login, is their own employees.
    const team = pathname.startsWith('/admin-users') ? ownTeamPage() : null
    if (blocked && team) router.replace(team)
    else if (blocked && pathname === '/dashboard' && home && home !== '/dashboard') router.replace(home)
  }, [blocked, pathname, home, router])

  // A password KDC+ set (a new hospital's login): changed first; the server refuses everything else until then.
  if (hydrated && session && !foreign && session.mustChangePassword) return <MustChangePassword session={session} kind="admin" />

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

  if (hydrated && session && foreign) return <WrongPortal portal="admin" session={session} />

  if (!hydrated || !session || foreign || !referenceReady) {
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
        <main className="w-full min-w-0 flex-1 p-3 sm:p-4 lg:p-6">
          {blocked ? (
            <NoAccess what={page?.label ?? 'this page'} home={home} />
          ) : (
            children
          )}
        </main>
      </div>
      <GlobalOverlays />
    </div>
  )
}

