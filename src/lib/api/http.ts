'use client'
import { loginUrl } from '@/lib/portal'
import { useSessionStore } from '@/store/session.store'
import { API_URL } from './config'
import { forgetReads, requestEnded, requestStarted } from './activity'
import { ApiError } from './errors'
import { forgetPatientDrafts } from './patient-drafts'
import { refreshAccess } from './session'

type Query = Record<string, string | number | boolean | null | undefined>

interface Options {
  query?: Query
  body?: unknown
  /** Return the raw Response (downloads). */
  raw?: boolean
  /** Extra request headers, e.g. an Idempotency-Key so a retried payment returns the same one. */
  headers?: Record<string, string>
  /** For the few calls the server takes minutes over (a backup). */
  timeoutMs?: number
}

const TIMEOUT_MS = 30_000

export function qs(query?: Query): string {
  if (!query) return ''
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

/** The session of this portal ended: to its own sign-in page (other portals stay signed in). */
function onSessionEnded() {
  const { portal, signOut } = useSessionStore.getState()
  signOut(portal)
  if (portal === 'patient') forgetPatientDrafts()
  if (typeof window === 'undefined') return
  const target = loginUrl(portal, window.location.pathname + window.location.search)
  if (window.location.pathname !== target.split('?')[0]) window.location.replace(target)
}

async function send(method: string, path: string, opts: Options, token: string | null): Promise<Response> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? TIMEOUT_MS)
  try {
    // A FormData body (uploads) sets its own multipart content type.
    const form = typeof FormData !== 'undefined' && opts.body instanceof FormData
    return await fetch(`${API_URL}${path}${qs(opts.query)}`, {
      method,
      headers: { ...opts.headers, ...(opts.body !== undefined && !form ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: form ? (opts.body as FormData) : opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store',
      signal: ctrl.signal,
    })
  } catch {
    throw new ApiError('Can’t reach the KDC+ server. Check your connection and try again.', 0)
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Calls the backend with the session's access token. On 401 it refreshes once
 * (through the API's /web-session/<portal>/refresh) and retries; if that fails the session
 * has ended and the admin is sent to sign in. The `{code, message, data, errors}`
 * envelope is unwrapped; failures become an ApiError with the server's message
 * and field errors.
 */
const forbidden = new Set<() => void>()
/** Called on every 403 (e.g. so cached Partner-portal permissions are fetched again). Returns the unsubscribe. */
export function onForbidden(fn: () => void): () => void {
  forbidden.add(fn)
  return () => {
    forbidden.delete(fn)
  }
}

/** A 429's message, with the wait the server asked for. */
function tooMany(retryAfter: string | null): string {
  const s = Number(retryAfter)
  return s > 0 ? `Too many requests. Please wait ${s} second${s === 1 ? '' : 's'} and try again.` : 'Too many requests. Please wait a moment and try again.'
}

export async function request<T>(method: string, path: string, opts: Options = {}): Promise<T> {
  requestStarted()
  try {
    const data = await requestOnce<T>(method, path, opts)
    // A change was saved: screens opened again must not start from copies older than it.
    if (method !== 'GET') forgetReads()
    return data
  } finally {
    requestEnded()
  }
}

async function requestOnce<T>(method: string, path: string, opts: Options): Promise<T> {
  let res = await send(method, path, opts, useSessionStore.getState().accessToken)
  if (res.status === 401) {
    const token = await refreshAccess()
    if (!token) {
      onSessionEnded()
      throw new ApiError('Your session has ended. Please sign in again.', 401)
    }
    res = await send(method, path, opts, token)
    if (res.status === 401) {
      onSessionEnded()
      throw new ApiError('Your session has ended. Please sign in again.', 401)
    }
  }
  // Over the request allowance: a read waits as long as the server asks (up to 10 s) and tries once
  // more. Changes are never repeated automatically (they could apply twice); the message says how long to wait.
  if (res.status === 429 && method === 'GET') {
    const wait = Math.min(Number(res.headers.get('retry-after')) || 3, 10)
    await new Promise((r) => setTimeout(r, wait * 1000))
    res = await send(method, path, opts, useSessionStore.getState().accessToken)
  }
  if (opts.raw && res.ok) return res as T
  const json = (await res.json().catch(() => null)) as { code?: number; message?: string; data?: T; errors?: Record<string, string[]> | null; errorCode?: string | null; details?: Record<string, unknown> | null } | null
  if (!res.ok) {
    if (res.status === 403) forbidden.forEach((fn) => fn())
    // A 403's message is the server's reason (maker-checker, lapsed registration, "complete your profile"…), when it gives one.
    const message =
      res.status === 403 ? (json?.message && !/^forbidden( resource)?$/i.test(json.message) ? json.message : 'You don’t have permission to do this.') : res.status === 429 ? tooMany(res.headers.get('retry-after')) : (json?.message ?? 'Something went wrong. Please try again.')
    throw new ApiError(message, res.status, json?.errors ?? {}, json?.errorCode ?? null, json?.details ?? null)
  }
  return json?.data as T
}

/**
 * Types a downloaded file may keep. Files are opened from blob: URLs, which run with
 * the panel's own origin, so a file served as HTML, SVG, XML (or with no type, which
 * the browser would sniff) could run script as the signed-in person. Anything outside
 * this list becomes application/octet-stream: it can still be saved, never rendered.
 */
const VIEWABLE = /^(application\/(pdf|zip|json|octet-stream|vnd\.(openxmlformats-[\w.-]+|ms-excel))|image\/(png|jpe?g|webp|gif|heic|heif|avif)|text\/(csv|plain))$/i

function inert(blob: Blob): Blob {
  return VIEWABLE.test(blob.type.split(';')[0].trim()) ? blob : new Blob([blob], { type: 'application/octet-stream' })
}

export const api = {
  get: <T>(path: string, query?: Query) => request<T>('GET', path, { query }),
  post: <T>(path: string, body?: unknown, headers?: Record<string, string>) => request<T>('POST', path, { body: body ?? {}, headers }),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, { body: body ?? {} }),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, { body: body ?? {} }),
  del: <T>(path: string, body?: unknown) => request<T>('DELETE', path, { body }),
  /** A file from the backend (CSV, PDF…), as a Blob with its suggested name. */
  async file(path: string, query?: Query, timeoutMs?: number): Promise<{ blob: Blob; name: string | null }> {
    const res = await request<Response>('GET', path, { query, raw: true, timeoutMs })
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? null
    return { blob: inert(await res.blob()), name }
  },
  /** POST /files (multipart: file + purpose). The file must then be attached to a record, or the server deletes it after a day. */
  upload(file: File, purpose: string) {
    const body = new FormData()
    body.set('purpose', purpose)
    body.set('file', file)
    return request<{ id: number; name: string; mime: string; sizeBytes: number }>('POST', '/files', { body })
  },
}

/** Hands a downloaded file to the browser. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
