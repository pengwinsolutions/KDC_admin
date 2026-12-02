/**
 * The web panel's three portals, each with its own sign-in page, session cookie
 * and access token: the KDC+ Admin console (team), the Partner portal (pharmacy
 * owners and staff) and the patient portal. Shared by the proxy, the /session
 * route handler and the client, so it imports nothing.
 */

/** The account type each portal signs in (as the session store names it). */
export type PortalKind = 'admin' | 'pharmacy' | 'patient'

/** The portal's name in /session/<segment>/… and in its cookie names. */
export const SEGMENT: Record<PortalKind, 'admin' | 'partner' | 'patient'> = { admin: 'admin', pharmacy: 'partner', patient: 'patient' }
export const KIND_OF_SEGMENT: Record<string, PortalKind | undefined> = { admin: 'admin', partner: 'pharmacy', patient: 'patient' }

/**
 * Each portal's sign-in page, home and forgot-password page. Everyone signs in on
 * one page (/login): the KDC+ team and pharmacy partners with an email or mobile
 * number and password, patients with their mobile number and an SMS code. The
 * account decides which portal opens. /partner/login and /my/login still work and
 * forward there.
 */
/** Where each portal signs in: patients on their own mobile-number page (sign in or create an account, as in the app). */
export const LOGIN: Record<PortalKind, string> = { admin: '/login', pharmacy: '/login', patient: '/my/login' }
export const PORTAL_HOME: Record<PortalKind, string> = { admin: '/dashboard', pharmacy: '/pharmacy-portal', patient: '/my' }
export const FORGOT: Partial<Record<PortalKind, string>> = { admin: '/forgot-password', pharmacy: '/partner/forgot-password' }
export const PORTAL_NAME: Record<PortalKind, string> = { admin: 'KDC+ Admin console', pharmacy: 'KDC+ Partner portal', patient: 'My KDC+' }

/** The httpOnly refresh-token cookie, scoped to that portal's /session path. */
export const refreshCookie = (k: PortalKind) => `kdc_rt_${SEGMENT[k]}`
/** A secret-free "signed in" marker on path /, so the proxy can send signed-out visitors to sign in before rendering. */
export const presenceCookie = (k: PortalKind) => `kdc_in_${SEGMENT[k]}`

const under = (p: string, base: string) => p === base || p.startsWith(base + '/')

/** Pages anyone may open: the sign-in, forgot-password and invitation pages, and the public legal pages. */
export function isPublicPath(pathname: string): boolean {
  return ['/login', '/forgot-password', '/partner/login', '/partner/forgot-password', '/partner/invite', '/my/login', '/legal'].some((p) => under(pathname, p))
}

/** The portal a page belongs to. Anything not partner or patient is the Admin console. */
export function portalOfPath(pathname: string): PortalKind {
  if (under(pathname, '/pharmacy-portal') || under(pathname, '/partner')) return 'pharmacy'
  if (under(pathname, '/my')) return 'patient'
  return 'admin'
}

/**
 * Where to go after signing in: `next` only when it is a same-origin path of
 * this portal (never a sign-in page, `//host`, `/\host`, a scheme or control
 * characters); otherwise null.
 */
export function safeNext(next: string | null | undefined, kind: PortalKind): string | null {
  if (!next || next.length > 1024 || !next.startsWith('/') || next.startsWith('//')) return null
  // Backslashes and control characters: browsers treat "/\evil.com" as "//evil.com".
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return null
  let url: URL
  try {
    url = new URL(next, 'http://kdc.invalid')
  } catch {
    return null
  }
  if (url.origin !== 'http://kdc.invalid') return null
  if (isPublicPath(url.pathname) || portalOfPath(url.pathname) !== kind) return null
  return url.pathname + url.search + url.hash
}

/** The portal's sign-in page, remembering the page that was asked for. */
export function loginUrl(kind: PortalKind, next?: string | null): string {
  const safe = safeNext(next, kind)
  return safe ? `${LOGIN[kind]}?next=${encodeURIComponent(safe)}` : LOGIN[kind]
}
