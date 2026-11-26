import { NextResponse, type NextRequest } from 'next/server'
import { LOGIN, PORTAL_HOME, isPublicPath, loginUrl, portalOfPath, presenceCookie, safeNext } from '@/lib/portal'

/**
 * Signed-out visitors go to the one sign-in page (/login, with ?next=) before
 * anything renders. A partner or patient who is already signed in and lands on
 * /login (say, after opening an Admin console link) goes back to their own portal
 * instead of seeing the sign-in form again; a team session is handled by the page.
 *
 * This is an optimistic check on each portal's secret-free "signed in" cookie
 * (set next to its httpOnly refresh cookie by /session/<portal>). The shells check
 * the real session, and the backend checks every call, so a forged marker only
 * shows an empty shell that then goes to sign in.
 *
 * Demo builds (no KDC+ server) keep their sessions in the browser: nothing to check here.
 */
const LIVE = Boolean(process.env.NEXT_PUBLIC_KDC_API_URL)

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl

  if (pathname === '/login') {
    const next = req.nextUrl.searchParams.get('next')
    // Signed in as a partner or patient only: back to that portal (the page they asked for, when it's theirs).
    if (LIVE && !req.cookies.has(presenceCookie('admin'))) {
      for (const kind of ['pharmacy', 'patient'] as const) {
        if (req.cookies.has(presenceCookie(kind))) return redirect(req, safeNext(next, kind) ?? PORTAL_HOME[kind])
      }
    }
  }
  // /partner on its own: the Partner portal's home.
  if (pathname === '/partner' || pathname === '/partner/') return redirect(req, '/pharmacy-portal')
  // KDC+ Plus admin screens moved from /membership to /subscriptions: keep old links and bookmarks working (subpath and query kept).
  if (pathname === '/membership' || pathname.startsWith('/membership/')) return redirect(req, `/subscriptions${pathname.slice('/membership'.length)}${search}`, 308)

  if (!LIVE || isPublicPath(pathname) || pathname === '/') return NextResponse.next()
  const portal = portalOfPath(pathname)
  if (req.cookies.has(presenceCookie(portal))) return NextResponse.next()
  return redirect(req, loginUrl(portal, pathname + search) || LOGIN[portal])
}

function redirect(req: NextRequest, to: string, status?: number) {
  const res = NextResponse.redirect(new URL(to, req.url), status)
  res.headers.set('cache-control', 'no-store')
  return res
}

export const config = {
  // Pages only: not the /session routes, Next's assets, or files in public/ (anything with a dot).
  matcher: ['/((?!session/|_next/|api/|.*\\..*).*)'],
}
