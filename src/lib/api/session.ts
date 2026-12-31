'use client'
import { useSessionStore, type AccountKind, type AdminSession } from '@/store/session.store'
import { SEGMENT } from '@/lib/portal'
import { API_URL } from './config'
import { ApiError } from './errors'
import { forgetPatientCarts, forgetPatientDrafts } from './patient-drafts'

/**
 * Live sign-in, one session per portal (Admin console, Partner portal, patient
 * portal). Each portal's refresh token lives in its own httpOnly, SameSite=Strict
 * cookie that the KDC+ API sets on /web-session/<portal> (this panel is a static,
 * browser-only app); scripts hold it only for the moment between sign-in and
 * handing it over. The short-lived access token stays in memory, per portal.
 * Refreshes and sign-out go through /web-session/<portal>, so signing out of one
 * portal leaves the others signed in. The panel and the API must be on the same
 * site (e.g. admin.kdcplus.in and api.kdcplus.in) for the cookie to be sent.
 */

interface SessionReply {
  accessToken: string
}

/** The portal this tab is showing. */
const current = (): AccountKind => useSessionStore.getState().portal

async function session<T>(kind: AccountKind, action: string, body?: unknown, token?: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_URL}/web-session/${SEGMENT[kind]}/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-kdc-session': '1', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'include',
      cache: 'no-store',
    })
  } catch {
    // Network down: a 503 keeps the person signed in and retries (restoreSession), as a server outage does.
    throw new ApiError('Can’t reach the KDC+ server. Please try again in a moment.', 503)
  }
  const json = (await res.json().catch(() => ({}))) as { message?: string; data?: T; errors?: Record<string, string[]> | null }
  if (!res.ok) throw new ApiError(json.message ?? 'Something went wrong. Please try again.', res.status, json.errors ?? {})
  return json.data as T
}

async function getJson<T>(path: string, accessToken: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_URL}${path}`, { headers: { authorization: `Bearer ${accessToken}` }, cache: 'no-store' })
  } catch {
    throw new ApiError('Can’t reach the KDC+ server. Check your connection and try again.', 0)
  }
  if (!res.ok) throw await asError(res)
  return ((await res.json()) as { data: T }).data
}

/** KDC+ team: name, email, role and permissions (GET /me). */
async function adminProfile(accessToken: string): Promise<AdminSession> {
  const me = await getJson<{ id: number; name: string | null; email: string; accountType: string; permissions: string[]; roles: { name: string }[]; passwordChangeRequired?: boolean }>('/me', accessToken)
  if (me.accountType !== 'admin') throw new ApiError('This isn’t a KDC+ team account.', 403)
  return { kind: 'admin', userId: me.id, email: me.email, name: me.name ?? me.email, role: (me.roles.find((r) => r.name === 'Super Admin') ?? me.roles[0])?.name ?? 'Admin', signedInAt: new Date().toISOString(), permissions: me.permissions, ...(me.passwordChangeRequired ? { mustChangePassword: true } : {}) }
}

interface PharmacyMe {
  user: { id: number | string; name: string | null; email: string; mobile: string | null }
  role: 'owner' | 'employee'
  pharmacy: { code: string; name: string; status: string; city?: string | null; locality?: string | null; phone?: string | null }
  /** KDC+ created or reset this password: only changing it works until then. */
  passwordChangeRequired?: boolean
}

/** Pharmacy partner owner or staff (GET /pharmacy-portal/me). */
async function pharmacyProfile(accessToken: string): Promise<AdminSession> {
  const me = await getJson<PharmacyMe>('/pharmacy-portal/me', accessToken)
  return {
    kind: 'pharmacy',
    userId: me.user.id,
    email: me.user.email,
    name: me.user.name ?? me.user.email,
    role: me.role === 'owner' ? 'Owner' : 'Staff',
    signedInAt: new Date().toISOString(),
    permissions: [],
    pharmacy: me.pharmacy,
    pharmacyRole: me.role === 'owner' ? 'owner' : 'employee',
    mobile: me.user.mobile ?? undefined,
    ...(me.passwordChangeRequired ? { mustChangePassword: true } : {}),
  }
}

/** Patient (GET /patient/me, the same profile the mobile app reads). */
async function patientProfile(accessToken: string): Promise<AdminSession> {
  const me = await getJson<{ name: string | null; mobile: string; email: string | null; profileCompleted: boolean }>('/patient/me', accessToken)
  return { kind: 'patient', email: me.email ?? '', name: me.name?.trim() || `+91 ${me.mobile}`, role: 'Patient', signedInAt: new Date().toISOString(), permissions: [], mobile: me.mobile, profileCompleted: me.profileCompleted }
}

/** Who the token belongs to, for the portal it signed in to. */
function profile(accessToken: string, kind: AccountKind): Promise<AdminSession> {
  return kind === 'pharmacy' ? pharmacyProfile(accessToken) : kind === 'patient' ? patientProfile(accessToken) : adminProfile(accessToken)
}

/** Done: signed in to that portal. Not done: a KDC+ team account with two-step sign-in, waiting for the emailed code. */
export type SignInStep = { done: true; kind: 'admin' | 'pharmacy' } | { done: false; email: string; otp: { codeLength: number; expiresInSeconds: number; resendAfterSeconds: number } }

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

/**
 * Checks who the token belongs to first (a pharmacy login that isn't a pharmacy
 * account must not open the portal), then moves the refresh token into this
 * app's httpOnly cookie and keeps only the access token.
 */
async function adopt(pair: TokenPair, kind: AccountKind): Promise<void> {
  let who: AdminSession
  try {
    who = await profile(pair.accessToken, kind)
  } catch (e) {
    // Don't leave a session open on the server that nobody can use.
    await fetch(`${API_URL}/auth/logout`, { method: 'POST', headers: { authorization: `Bearer ${pair.accessToken}` } }).catch(() => undefined)
    throw e
  }
  await session(kind, 'adopt', { refreshToken: pair.refreshToken, refreshExpiresIn: pair.refreshExpiresIn })
  useSessionStore.getState().signIn(who, pair.accessToken)
}

/**
 * The one sign-in page (/login), step 1: email or mobile number and password for
 * the KDC+ team and pharmacy partners alike. The server says whose account it is (accountType), and
 * the session goes to that portal: Admin console or Partner portal. KDC+ team
 * accounts with two-step sign-in get a code by email (step 2).
 */
export async function signInLive(identifier: string, password: string): Promise<SignInStep> {
  const r = await auth<TokenPair & { accountType: 'admin' | 'pharmacy'; email?: string; otpRequired: boolean; codeLength: number; expiresInSeconds: number; resendAfterSeconds: number }>('login', { identifier, password })
  // Two-step sign-in: the code went to the account's email (also when signing in by mobile number); step 2 needs it.
  if (r.otpRequired) return { done: false, email: r.email ?? identifier, otp: { codeLength: r.codeLength, expiresInSeconds: r.expiresInSeconds, resendAfterSeconds: r.resendAfterSeconds } }
  const kind = r.accountType === 'pharmacy' ? 'pharmacy' : 'admin'
  await adopt(r, kind)
  return { done: true, kind }
}

/** Step 2 for two-factor accounts: the emailed code. */
export async function verifyCodeLive(email: string, code: string): Promise<void> {
  await adopt(await auth<TokenPair>('otp/verify', { accountType: 'admin', email, code }), 'admin')
}

/** Patients, step 1: an SMS code to the mobile number (as in the KDC+ app). */
export async function requestPatientOtp(mobile: string): Promise<{ resendAfterSeconds: number; codeLength: number }> {
  const r = await auth<{ resendAfterSeconds?: number; codeLength?: number }>('otp/request', { accountType: 'patient', mobile })
  return { resendAfterSeconds: r?.resendAfterSeconds ?? 30, codeLength: r?.codeLength ?? 6 }
}

/** Patients, step 2: the code. */
export async function verifyPatientOtp(mobile: string, code: string): Promise<void> {
  await adopt(await auth<TokenPair>('otp/verify', { accountType: 'patient', mobile, code }), 'patient')
}

/** Invitation links (Partner portal): what the link is for, and whether it still works. */
export interface InvitationInfo {
  state: 'valid' | 'expired' | 'used' | 'revoked' | 'unavailable'
  name: string | null
  email: string | null
  role: 'owner' | 'employee'
  pharmacy: { name: string; city: string | null; locality: string | null }
  expiresAt: string
  passwordPolicy: { minLength: number; maxLength: number }
}

/** POST /auth/pharmacy/invitations/lookup (404: the link isn't valid). */
export function lookupInvitation(token: string): Promise<InvitationInfo> {
  return auth<InvitationInfo>('pharmacy/invitations/lookup', { token })
}

/** Accepts the invitation (sets the password) and signs in to the Partner portal. */
export async function acceptInvitation(token: string, password: string): Promise<void> {
  await adopt(await auth<TokenPair>('pharmacy/invitations/accept', { token, password, acceptTerms: true }), 'pharmacy')
}

/** This tab's session in that portal, on screen or parked. */
const sessionIn = (kind: AccountKind) => {
  const s = useSessionStore.getState()
  return s.portal === kind ? s.session : (s.others[kind]?.session ?? null)
}

/**
 * The cookie is shared by every tab. If someone else signed in from another one, this tab would
 * carry on under their account with the first person's name and data on screen: start it again instead.
 */
async function sameAccount(kind: AccountKind, accessToken: string): Promise<void> {
  const shown = sessionIn(kind)
  if (!shown) return
  const who = await profile(accessToken, kind)
  const id = (s: AdminSession) => s.userId ?? s.mobile
  if (id(who) === id(shown)) return
  window.location.reload()
  throw new ApiError('Another account signed in on this browser. Reloading…', 409)
}

const refreshing: Partial<Record<AccountKind, Promise<string | null>>> = {}

/**
 * A new access token for the portal from its cookie, or null when the session has
 * ended. When the server can't be reached it throws instead, so a short outage
 * never signs anyone out. One refresh at a time per portal in this tab, and across
 * tabs (Web Locks), because each refresh token works once and a second use signs
 * the account out everywhere.
 */
export function refreshAccess(kind: AccountKind = current()): Promise<string | null> {
  refreshing[kind] ??= (async () => {
    const run = async () => {
      try {
        const r = await session<SessionReply>(kind, 'refresh')
        await sameAccount(kind, r.accessToken)
        useSessionStore.getState().setAccessToken(r.accessToken, kind)
        return r.accessToken
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null
        throw e instanceof ApiError ? e : new ApiError('Can’t reach the KDC+ server. Please try again in a moment.', 503)
      }
    }
    try {
      return typeof navigator !== 'undefined' && navigator.locks ? await navigator.locks.request(`kdc-refresh-${SEGMENT[kind]}`, run) : await run()
    } finally {
      delete refreshing[kind]
    }
  })()
  return refreshing[kind]!
}

const restoring: Partial<Record<AccountKind, boolean>> = {}

const SIGNED_OUT_KEY = 'kdc-signed-out-reason'

function rememberSignedOutReason(message: string) {
  try {
    sessionStorage.setItem(SIGNED_OUT_KEY, message)
  } catch {
    // storage blocked: the sign-in page just shows no reason
  }
}

/** Why this tab was signed out by the server on restore (e.g. "This pharmacy is not active…"), once; null if it wasn't. For the sign-in page. */
export function takeSignedOutReason(): string | null {
  try {
    const m = sessionStorage.getItem(SIGNED_OUT_KEY)
    if (m !== null) sessionStorage.removeItem(SIGNED_OUT_KEY)
    return m
  } catch {
    return null
  }
}

/** On page load: restore the current portal's session from its cookie, if there is one. */
export async function restoreSession(kind: AccountKind = current()): Promise<void> {
  const store = useSessionStore.getState()
  if (store.portal === kind && store.restored) return
  if (restoring[kind]) return
  restoring[kind] = true
  let token: string | null
  try {
    token = await refreshAccess(kind)
  } catch (e) {
    // The server can't be reached (or is rate-limiting refreshes): say so and try again, rather than signing out.
    // A 429 waits longer, so the retries don't keep tripping the limit.
    restoring[kind] = false
    store.setOffline(true, kind)
    setTimeout(() => void restoreSession(kind), e instanceof ApiError && e.status === 429 ? 30_000 : 3000)
    return
  }
  try {
    store.setOffline(false, kind)
    if (token) {
      try {
        store.signIn(await profile(token, kind), token)
        return
      } catch (e) {
        // The account may no longer use this portal (say, a deactivated pharmacy): end the session so its cookies
        // clear (otherwise /login sends the visitor straight back here, in a loop) and keep the server's reason for the sign-in page.
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
          rememberSignedOutReason(e.message)
          await session(kind, 'logout', undefined, token).catch(() => undefined)
        }
        // fall through: treated as signed out
      }
    }
    store.signOut(kind)
    if (kind === 'patient') forgetPatientDrafts()
    store.markRestored(kind)
  } finally {
    restoring[kind] = false
  }
}

/** Signs out of the current portal on the server (the session is revoked) and clears its cookie. Other portals stay signed in. */
export async function signOutLive(kind: AccountKind = current()): Promise<void> {
  const store = useSessionStore.getState()
  const token = store.portal === kind ? store.accessToken : (store.others[kind]?.accessToken ?? null)
  store.signOut(kind)
  if (kind === 'patient') {
    forgetPatientDrafts()
    forgetPatientCarts()
  }
  await session(kind, 'logout', undefined, token ?? undefined).catch(() => undefined)
}

/** Sends a code to set a first password (invited admins and pharmacy people) or reset a forgotten one. */
export async function requestPasswordCode(email: string, accountType: 'admin' | 'pharmacy' = 'admin'): Promise<void> {
  await auth('password/forgot', { accountType, email })
}

export async function resetPassword(email: string, code: string, newPassword: string, accountType: 'admin' | 'pharmacy' = 'admin'): Promise<void> {
  await auth('password/reset', { accountType, email, code, newPassword })
}

async function asError(res: Response) {
  const json = (await res.json().catch(() => ({}))) as { message?: string; errors?: Record<string, string[]> | null }
  return new ApiError(json.message ?? 'Something went wrong. Please try again.', res.status, json.errors ?? {})
}
