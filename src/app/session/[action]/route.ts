import { createHash } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'

/**
 * The admin session's refresh token, kept server side in an httpOnly cookie.
 *
 *   POST /session/adopt    {refreshToken, refreshExpiresIn} → stores it (after sign-in)
 *   POST /session/refresh  → a new access token; the cookie is rotated
 *   POST /session/logout   (Authorization: Bearer <access>) → revokes the session, clears the cookie
 *
 * Only same-origin calls with the `x-kdc-session` header are accepted (no form or
 * cross-site request can send it), and the cookie is SameSite=Strict.
 */

export const dynamic = 'force-dynamic'

const COOKIE = 'kdc_admin_rt'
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
    const body = (await req.json().catch(() => ({}))) as { refreshToken?: unknown; refreshExpiresIn?: unknown }
    if (typeof body.refreshToken !== 'string' || !TOKEN.test(body.refreshToken)) return reply(422, 'Invalid session.')
    const maxAge = Math.max(60, Math.min(Number(body.refreshExpiresIn) || 0, 90 * 86_400))
    const res = reply(200, 'Signed in')
    res.cookies.set(COOKIE, body.refreshToken, cookieOptions(req, maxAge))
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
          headers: { 'content-type': 'application/json', 'user-agent': req.headers.get('user-agent') ?? 'kdc-admin-panel' },
          body: JSON.stringify({ refreshToken: token }),
        }),
      }
      recent.set(key, entry)
    }
    const result = await entry.result
    const pair = result.status === 200 ? result.body?.data : null
    // The server is down or overloaded: keep the cookie, so the admin stays signed in once it's back.
    if (!pair && result.status !== 401) {
      recent.delete(key)
      return reply(503, 'Can’t reach the KDC+ server. Please try again in a moment.')
    }
    if (!pair) {
      recent.delete(key)
      const res = reply(401, 'Your session has ended. Please sign in again.')
      res.cookies.set(COOKIE, '', { ...cookieOptions(req, 0) })
      return res
    }
    const res = reply(200, 'OK', { accessToken: pair.accessToken })
    res.cookies.set(COOKIE, pair.refreshToken, cookieOptions(req, pair.refreshExpiresIn))
    return res
  }

  if (action === 'logout') {
    const auth = req.headers.get('authorization')
    const out = auth?.startsWith('Bearer ') ? await backend('/auth/logout', { method: 'POST', headers: { authorization: auth } }) : { status: 401 }
    // An expired access token: use the cookie once more so the server-side session is really ended.
    const token = req.cookies.get(COOKIE)?.value
    if (out.status !== 200 && token && TOKEN.test(token)) {
      const fresh = await backend<{ accessToken: string }>('/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: token }) })
      if (fresh.status === 200 && fresh.body) await backend('/auth/logout', { method: 'POST', headers: { authorization: `Bearer ${fresh.body.data.accessToken}` } })
    }
    const res = reply(200, 'Signed out')
    res.cookies.set(COOKIE, '', { ...cookieOptions(req, 0) })
    return res
  }

  return reply(404, 'Not found.')
}
