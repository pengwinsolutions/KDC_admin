import { createHash } from 'node:crypto'
import { isIP } from 'node:net'
import { NextResponse, type NextRequest } from 'next/server'

/**
 * The session's refresh token, kept server side in an httpOnly cookie. The same
 * mechanism serves all three portals (KDC+ team, pharmacy partners, patients):
 * a second cookie remembers which kind of account it is, so a reload restores
 * the right portal. That cookie is only a hint for the panel; the backend checks
 * every call against the account the token belongs to.
 *
 *   POST /session/adopt    {refreshToken, refreshExpiresIn, kind} → stores it (after sign-in)
 *   POST /session/refresh  → a new access token and the account kind; the cookie is rotated
 *   POST /session/logout   (Authorization: Bearer <access>) → revokes the session, clears the cookie
 *
 * Only same-origin calls with the `x-kdc-session` header are accepted (no form or
 * cross-site request can send it), and the cookie is SameSite=Strict.
 */

export const dynamic = 'force-dynamic'

const COOKIE = 'kdc_admin_rt'
const KIND_COOKIE = 'kdc_kind'
const KINDS = ['admin', 'pharmacy', 'patient'] as const
type Kind = (typeof KINDS)[number]
const asKind = (v: unknown): Kind | null => (KINDS.includes(v as Kind) ? (v as Kind) : null)
const BACKEND = (process.env.KDC_API_INTERNAL_URL || process.env.NEXT_PUBLIC_KDC_API_URL || '').replace(/\/+$/, '')
const TOKEN = /^kdc_rt_[A-Za-z0-9_-]{20,200}$/

type Envelope<T> = { code: number; message: string; data: T; errors: Record<string, string[]> | null }
const reply = (status: number, message: string, data: unknown = null) => NextResponse.json({ code: status < 400 ? 1 : 0, message, data, errors: null }, { status, headers: { 'cache-control': 'no-store' } })

function cookieOptions(req: NextRequest, maxAge: number) {
  const secure = req.nextUrl.protocol === 'https:' || process.env.NODE_ENV === 'production'
  return { httpOnly: true, secure, sameSite: 'strict' as const, path: '/session', maxAge }
}

/**
 * Refreshes that arrive together with the same token (two tabs reloading at once)
 * share one backend call: a refresh token works once, and reusing it would sign
 * the admin out everywhere. Kept for 10 s; this assumes one panel server, or
 * sticky sessions in front of several.
 */
const recent = new Map<string, { at: number; result: Promise<{ status: number; body: Envelope<{ accessToken: string; refreshToken: string; refreshExpiresIn: number }> | null }> }>()

/**
 * The browser's address, for the backend's sign-in records and rate limits: the
 * last X-Forwarded-For entry, i.e. the address the hop in front of this server saw
 * (Next fills the header with the socket address when nothing set it). Earlier
 * entries can be typed by anyone and are dropped. Run the panel behind a proxy
 * that sets X-Forwarded-For, or exposed directly; the backend believes the header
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

export async function POST(req: NextRequest, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params
  if (!BACKEND) return reply(503, 'The KDC+ server address is not configured.')
  if (req.headers.get('x-kdc-session') !== '1') return reply(403, 'Not allowed.')
  const origin = req.headers.get('origin')
  if (origin && origin !== req.nextUrl.origin) return reply(403, 'Not allowed.')

  if (action === 'adopt') {
    const body = (await req.json().catch(() => ({}))) as { refreshToken?: unknown; refreshExpiresIn?: unknown; kind?: unknown }
    if (typeof body.refreshToken !== 'string' || !TOKEN.test(body.refreshToken)) return reply(422, 'Invalid session.')
    const kind = body.kind === undefined ? 'admin' : asKind(body.kind)
    if (!kind) return reply(422, 'Invalid session.')
    const maxAge = Math.max(60, Math.min(Number(body.refreshExpiresIn) || 0, 90 * 86_400))
    const res = reply(200, 'Signed in')
    res.cookies.set(COOKIE, body.refreshToken, cookieOptions(req, maxAge))
    res.cookies.set(KIND_COOKIE, kind, cookieOptions(req, maxAge))
    return res
  }

  if (action === 'refresh') {
    const token = req.cookies.get(COOKIE)?.value
    if (!token || !TOKEN.test(token)) return reply(401, 'Your session has ended. Please sign in again.')
    const key = createHash('sha256').update(token).digest('hex')
    const now = Date.now()
    for (const [k, v] of recent) if (now - v.at > 10_000) recent.delete(k)
    let entry = recent.get(key)
    if (!entry) {
      entry = {
        at: now,
        result: backend<{ accessToken: string; refreshToken: string; refreshExpiresIn: number }>('/auth/refresh', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'user-agent': req.headers.get('user-agent') ?? 'kdc-admin-panel', ...clientIp(req) },
          body: JSON.stringify({ refreshToken: token }),
        }),
      }
      recent.set(key, entry)
    }
    const result = await entry.result
    const pair = result.status === 200 ? result.body?.data : null
    // The server is down or overloaded: keep the cookie, so the admin stays signed in once it's back.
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
      res.cookies.set(COOKIE, '', { ...cookieOptions(req, 0) })
      res.cookies.set(KIND_COOKIE, '', { ...cookieOptions(req, 0) })
      return res
    }
    // Sessions adopted before the kind cookie existed were all admin sessions.
    const kind = asKind(req.cookies.get(KIND_COOKIE)?.value) ?? 'admin'
    const res = reply(200, 'OK', { accessToken: pair.accessToken, kind })
    res.cookies.set(COOKIE, pair.refreshToken, cookieOptions(req, pair.refreshExpiresIn))
    res.cookies.set(KIND_COOKIE, kind, cookieOptions(req, pair.refreshExpiresIn))
    return res
  }

  if (action === 'logout') {
    const auth = req.headers.get('authorization')
    const out = auth?.startsWith('Bearer ') ? await backend('/auth/logout', { method: 'POST', headers: { authorization: auth, ...clientIp(req) } }) : { status: 401 }
    // An expired access token: use the cookie once more so the server-side session is really ended.
    const token = req.cookies.get(COOKIE)?.value
    if (out.status !== 200 && token && TOKEN.test(token)) {
      const fresh = await backend<{ accessToken: string }>('/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json', ...clientIp(req) }, body: JSON.stringify({ refreshToken: token }) })
      if (fresh.status === 200 && fresh.body) await backend('/auth/logout', { method: 'POST', headers: { authorization: `Bearer ${fresh.body.data.accessToken}`, ...clientIp(req) } })
    }
    const res = reply(200, 'Signed out')
    res.cookies.set(COOKIE, '', { ...cookieOptions(req, 0) })
    res.cookies.set(KIND_COOKIE, '', { ...cookieOptions(req, 0) })
    return res
  }

  return reply(404, 'Not found.')
}
