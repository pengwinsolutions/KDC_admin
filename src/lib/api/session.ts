'use client'
import { useSessionStore, type AdminSession } from '@/store/session.store'
import { API_URL } from './config'
import { ApiError } from './errors'

/**
 * Live sign-in. The refresh token lives in an httpOnly, SameSite=Strict cookie
 * set by this app's /session routes (server side); scripts hold it only for the
 * moment between sign-in and handing it over. The short-lived access token stays
 * in memory. Refreshes and sign-out go through /session.
 */

interface SessionReply {
  accessToken: string
}


async function session<T>(action: string, body?: unknown, token?: string): Promise<T> {
  const res = await fetch(`/session/${action}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-kdc-session': '1', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
    cache: 'no-store',
  })
  const json = (await res.json().catch(() => ({}))) as { message?: string; data?: T; errors?: Record<string, string[]> | null }
  if (!res.ok) throw new ApiError(json.message ?? 'Something went wrong. Please try again.', res.status, json.errors ?? {})
  return json.data as T
}

/** Who the token belongs to: name, email, role and permissions. */
async function profile(accessToken: string): Promise<AdminSession> {
  const res = await fetch(`${API_URL}/me`, { headers: { authorization: `Bearer ${accessToken}` }, cache: 'no-store' })
  if (!res.ok) throw await asError(res)
  const me = ((await res.json()) as { data: { name: string | null; email: string; accountType: string; permissions: string[]; roles: { name: string }[] } }).data
  if (me.accountType !== 'admin') throw new ApiError('This account can’t use the admin panel.', 403)
  return { email: me.email, name: me.name ?? me.email, role: me.roles[0]?.name ?? 'Admin', signedInAt: new Date().toISOString(), permissions: me.permissions }
}

export type SignInStep = { done: true } | { done: false; otp: { codeLength: number; expiresInSeconds: number; resendAfterSeconds: number } }

interface TokenPair {
  accessToken: string
  refreshToken: string
  refreshExpiresIn: number
}

/** Calls the backend's public auth routes from the browser, so sign-ins are logged and limited by the admin's own address. */
async function auth<T>(path: string, body: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_URL}/auth/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' })
  } catch {
    throw new ApiError('Can’t reach the KDC+ server. Check your connection and try again.', 0)
  }
  if (!res.ok) throw await asError(res)
  return ((await res.json()) as { data: T }).data
}

/** Moves the refresh token into this app's httpOnly cookie and keeps only the access token. */
async function adopt(pair: TokenPair): Promise<void> {
  await session('adopt', { refreshToken: pair.refreshToken, refreshExpiresIn: pair.refreshExpiresIn })
  useSessionStore.getState().signIn(await profile(pair.accessToken), pair.accessToken)
}

/** Step 1: email and password. Two-factor accounts get a code by email (step 2). */
export async function signInLive(email: string, password: string): Promise<SignInStep> {
  const r = await auth<TokenPair & { otpRequired: boolean; codeLength: number; expiresInSeconds: number; resendAfterSeconds: number }>('admin/login', { email, password })
  if (r.otpRequired) return { done: false, otp: { codeLength: r.codeLength, expiresInSeconds: r.expiresInSeconds, resendAfterSeconds: r.resendAfterSeconds } }
  await adopt(r)
  return { done: true }
}

/** Step 2 for two-factor accounts: the emailed code. */
export async function verifyCodeLive(email: string, code: string): Promise<void> {
  await adopt(await auth<TokenPair>('otp/verify', { accountType: 'admin', email, code }))
}

let refreshing: Promise<string | null> | null = null

/**
 * A new access token from the cookie, or null when the session has ended. When the
 * server can't be reached it throws instead, so a short outage never signs anyone out.
 * One refresh at a time in this tab, and across tabs (Web Locks), because each
 * refresh token works once and a second use signs the account out everywhere.
 */
export function refreshAccess(): Promise<string | null> {
  refreshing ??= (async () => {
    const run = async () => {
      try {
        const r = await session<SessionReply>('refresh')
        useSessionStore.getState().setAccessToken(r.accessToken)
        return r.accessToken
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null
        throw e instanceof ApiError ? e : new ApiError('Can’t reach the KDC+ server. Please try again in a moment.', 503)
      }
    }
    try {
      return typeof navigator !== 'undefined' && navigator.locks ? await navigator.locks.request('kdc-admin-refresh', run) : await run()
    } finally {
      refreshing = null
    }
  })()
  return refreshing
}

/** On page load: restore the session from the cookie, if there is one. */
export async function restoreSession(): Promise<void> {
  const store = useSessionStore.getState()
  if (store.restored) return
  let token: string | null
  try {
    token = await refreshAccess()
  } catch {
    // The server can't be reached: say so and try again shortly, rather than signing out.
    store.setOffline(true)
    setTimeout(() => void restoreSession(), 3000)
    return
  }
  store.setOffline(false)
  if (token) {
    try {
      store.signIn(await profile(token), token)
      return
    } catch {
      // fall through: treated as signed out
    }
  }
  useSessionStore.getState().signOut()
  useSessionStore.getState().markRestored()
}

/** Signs out on the server (the session is revoked) and clears the cookie. */
export async function signOutLive(): Promise<void> {
  const token = useSessionStore.getState().accessToken
  useSessionStore.getState().signOut()
  await session('logout', undefined, token ?? undefined).catch(() => undefined)
}

/** Sends a code to set a first password (invited admins) or reset a forgotten one. */
export async function requestPasswordCode(email: string): Promise<void> {
  const res = await fetch(`${API_URL}/auth/password/forgot`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ accountType: 'admin', email }) })
  if (!res.ok) throw await asError(res)
}

export async function resetPassword(email: string, code: string, newPassword: string): Promise<void> {
  const res = await fetch(`${API_URL}/auth/password/reset`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ accountType: 'admin', email, code, newPassword }) })
  if (!res.ok) throw await asError(res)
}

async function asError(res: Response) {
  const json = (await res.json().catch(() => ({}))) as { message?: string; errors?: Record<string, string[]> | null }
  return new ApiError(json.message ?? 'Something went wrong. Please try again.', res.status, json.errors ?? {})
}
