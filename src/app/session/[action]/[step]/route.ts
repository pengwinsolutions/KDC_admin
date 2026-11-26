import { createHash } from 'node:crypto'
import { isIP } from 'node:net'
import { NextResponse, type NextRequest } from 'next/server'
import { KIND_OF_SEGMENT, SEGMENT, presenceCookie, refreshCookie, type PortalKind } from '@/lib/portal'

/**
 * One session per portal, so the KDC+ team, a pharmacy partner and a patient can
 * be signed in side by side in one browser (e.g. two tabs), and signing out of
 * one leaves the others alone. Each portal's refresh token lives in its own
 * httpOnly, SameSite=Strict cookie scoped to /session/<portal>; a secret-free
 * marker cookie on / tells the proxy that the portal has a session.
 *
 *   POST /session/<admin|partner|patient>/adopt    {refreshToken, refreshExpiresIn} → stores it (after sign-in)
 *   POST /session/<portal>/refresh                 → a new access token; the cookie is rotated
 *   POST /session/<portal>/logout                  (Authorization: Bearer <access>) → revokes the session, clears the cookies
 *
 * Only same-origin calls with the `x-kdc-session` header are accepted (no form or
 * cross-site request can send it). The backend checks every call against the
 * account the token belongs to; the portal here only picks the cookie.
 *
 * Sessions from before portals were split (one `kdc_admin_rt` cookie and a
 * `kdc_kind` hint, path /session) are honoured once by their own portal's refresh
 * and moved to the new cookie; the old cookies are then cleared.
 */

export const dynamic = 'force-dynamic'

const LEGACY_COOKIE = 'kdc_admin_rt'
const LEGACY_KIND = 'kdc_kind'
const BACKEND = (process.env.KDC_API_INTERNAL_URL || process.env.NEXT_PUBLIC_KDC_API_URL || '').replace(/\/+$/, '')
const TOKEN = /^kdc_rt_[A-Za-z0-9_-]{20,200}$/
const MAX_AGE = 90 * 86_400

type Pair = { accessToken: string; refreshToken: string; refreshExpiresIn: number }
type Envelope<T> = { code: number; message: string; data: T; errors: Record<string, string[]> | null }
const reply = (status: number, message: string, data: unknown = null) => NextResponse.json({ code: status < 400 ? 1 : 0, message, data, errors: null }, { status, headers: { 'cache-control': 'no-store' } })

const secure = (req: NextRequest) => req.nextUrl.protocol === 'https:' || process.env.NODE_ENV === 'production'

function setSession(res: NextResponse, req: NextRequest, kind: PortalKind, token: string, maxAge: number) {
  const age = Math.max(60, Math.min(Math.floor(maxAge) || 0, MAX_AGE))
  res.cookies.set(refreshCookie(kind), token, { httpOnly: true, secure: secure(req), sameSite: 'strict', path: `/session/${SEGMENT[kind]}`, maxAge: age })
  res.cookies.set(presenceCookie(kind), '1', { httpOnly: true, secure: secure(req), sameSite: 'strict', path: '/', maxAge: age })
}

function clearSession(res: NextResponse, req: NextRequest, kind: PortalKind) {
  res.cookies.set(refreshCookie(kind), '', { httpOnly: true, secure: secure(req), sameSite: 'strict', path: `/session/${SEGMENT[kind]}`, maxAge: 0 })
  res.cookies.set(presenceCookie(kind), '', { httpOnly: true, secure: secure(req), sameSite: 'strict', path: '/', maxAge: 0 })
}

function clearLegacy(res: NextResponse, req: NextRequest) {
  for (const name of [LEGACY_COOKIE, LEGACY_KIND]) res.cookies.set(name, '', { httpOnly: true, secure: secure(req), sameSite: 'strict', path: '/session', maxAge: 0 })
}

/** The old single-session cookie, when it belongs to this portal (it was an admin session unless the hint says otherwise). */
function legacyToken(req: NextRequest, kind: PortalKind): string | null {
  const token = req.cookies.get(LEGACY_COOKIE)?.value
  if (!token || !TOKEN.test(token)) return null
  const hint = req.cookies.get(LEGACY_KIND)?.value
  const legacyKind: PortalKind = hint === 'pharmacy' || hint === 'patient' ? hint : 'admin'
  return legacyKind === kind ? token : null
}

/**
 * Refreshes that arrive together with the same token (two tabs reloading at once)
 * share one backend call: a refresh token works once, and reusing it would sign
 * the account out everywhere. Kept for 10 s; this assumes one panel server, or
 * sticky sessions in front of several.
 */
const recent = new Map<string, { at: number; result: Promise<{ status: number; body: Envelope<Pair> | null }> }>()

/**
 * The browser's address, for the backend's sign-in records and rate limits: the
 * last X-Forwarded-For entry, i.e. the address the hop in front of this server saw
 * (Next fills the header with the socket address when nothing set it). Earlier
 * entries can be typed by anyone and are dropped. The backend believes the header
 * only from this server's address (TRUST_PROXY).
 */
function clientIp(req: NextRequest): Record<string, string> {
  const last = req.headers.get('x-forwarded-for')?.split(',').pop()?.trim().replace(/^::ffff:/, '') ?? ''
  return isIP(last) ? { 'x-forwarded-for': last } : {}
}

async function backend<T>(path: string, init: RequestInit): Promise<{ status: number; body: Envelope<T> | null }> {
  try {
    const res = await fetch(`${BACKEND}${path}`, { ...init, cache: 'no-store', signal: AbortSignal.timeout(15_000) })
    return { status: res.status, body: (await res.json().catch(() => null)) as Envelope<T> | null }
  } catch {
    return { status: 503, body: null }
  }
}

// The first segment shares the legacy route's slug name (`[action]`, Next requires one name per level) but holds the portal.
export async function POST(req: NextRequest, ctx: { params: Promise<{ action: string; step: string }> }) {
  const { action: portal, step: action } = await ctx.params
  const kind = KIND_OF_SEGMENT[portal]
  if (!kind) return reply(404, 'Not found.')
  if (!BACKEND) return reply(503, 'The KDC+ server address is not configured.')
  if (req.headers.get('x-kdc-session') !== '1') return reply(403, 'Not allowed.')
  const origin = req.headers.get('origin')
  if (origin && origin !== req.nextUrl.origin) return reply(403, 'Not allowed.')

  if (action === 'adopt') {
    const body = (await req.json().catch(() => ({}))) as { refreshToken?: unknown; refreshExpiresIn?: unknown }
    if (typeof body.refreshToken !== 'string' || !TOKEN.test(body.refreshToken)) return reply(422, 'Invalid session.')
    const res = reply(200, 'Signed in')
    setSession(res, req, kind, body.refreshToken, Number(body.refreshExpiresIn))
    return res
  }

  if (action === 'refresh') {
    const own = req.cookies.get(refreshCookie(kind))?.value
    const legacy = own && TOKEN.test(own) ? null : legacyToken(req, kind)
    const token = own && TOKEN.test(own) ? own : legacy
    if (!token) {
      const res = reply(401, 'Your session has ended. Please sign in again.')
      clearSession(res, req, kind)
      return res
    }
    const key = createHash('sha256').update(token).digest('hex')
    const now = Date.now()
    for (const [k, v] of recent) if (now - v.at > 10_000) recent.delete(k)
    let entry = recent.get(key)
    if (!entry) {
      entry = {
        at: now,
        result: backend<Pair>('/auth/refresh', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'user-agent': req.headers.get('user-agent') ?? 'kdc-admin-panel', ...clientIp(req) },
          body: JSON.stringify({ refreshToken: token }),
        }),
      }
      recent.set(key, entry)
    }
    const result = await entry.result
    const pair = result.status === 200 ? result.body?.data : null
    // The server is down or overloaded: keep the cookie, so the person stays signed in once it's back.
    // Too many refreshes: keep the cookie (the token wasn't used) and say so, rather than "can't reach the server".
    if (!pair && result.status === 429) {
      recent.delete(key)
      return reply(429, result.body?.message || 'Too many sign-in attempts. Please wait a minute and try again.')
    }
    if (!pair && result.status !== 401) {
      recent.delete(key)
      return reply(503, 'Can’t reach the KDC+ server. Please try again in a moment.')
    }
    if (!pair) {
      recent.delete(key)
      const res = reply(401, 'Your session has ended. Please sign in again.')
      clearSession(res, req, kind)
      if (legacy) clearLegacy(res, req)
      return res
    }
    const res = reply(200, 'OK', { accessToken: pair.accessToken, kind })
    setSession(res, req, kind, pair.refreshToken, pair.refreshExpiresIn)
    if (legacy) clearLegacy(res, req)
    return res
  }

  if (action === 'logout') {
    const auth = req.headers.get('authorization')
    const out = auth?.startsWith('Bearer ') ? await backend('/auth/logout', { method: 'POST', headers: { authorization: auth, ...clientIp(req) } }) : { status: 401 }
    // An expired access token: use the cookie once more so the server-side session is really ended.
    const own = req.cookies.get(refreshCookie(kind))?.value
    const token = own && TOKEN.test(own) ? own : legacyToken(req, kind)
    if (out.status !== 200 && token) {
      const fresh = await backend<{ accessToken: string }>('/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json', ...clientIp(req) }, body: JSON.stringify({ refreshToken: token }) })
      if (fresh.status === 200 && fresh.body) await backend('/auth/logout', { method: 'POST', headers: { authorization: `Bearer ${fresh.body.data.accessToken}`, ...clientIp(req) } })
    }
    const res = reply(200, 'Signed out')
    clearSession(res, req, kind)
    if (legacyToken(req, kind)) clearLegacy(res, req)
    return res
  }

  return reply(404, 'Not found.')
}
