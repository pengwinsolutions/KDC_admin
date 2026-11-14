'use client'
import { useSessionStore } from '@/store/session.store'
import { API_URL } from './config'
import { ApiError } from './errors'
import { refreshAccess } from './session'

type Query = Record<string, string | number | boolean | null | undefined>

interface Options {
  query?: Query
  body?: unknown
  /** Return the raw Response (downloads). */
  raw?: boolean
}

const TIMEOUT_MS = 30_000

export function qs(query?: Query): string {
  if (!query) return ''
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

function onSessionEnded() {
  useSessionStore.getState().signOut()
  if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
    window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`)
  }
}

async function send(method: string, path: string, opts: Options, token: string | null): Promise<Response> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    return await fetch(`${API_URL}${path}${qs(opts.query)}`, {
      method,
      headers: { ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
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
 * (through this app's /session/refresh) and retries; if that fails the session
 * has ended and the admin is sent to sign in. The `{code, message, data, errors}`
 * envelope is unwrapped; failures become an ApiError with the server's message
 * and field errors.
 */
export async function request<T>(method: string, path: string, opts: Options = {}): Promise<T> {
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
  if (opts.raw && res.ok) return res as T
  const json = (await res.json().catch(() => null)) as { code?: number; message?: string; data?: T; errors?: Record<string, string[]> | null } | null
  if (!res.ok) {
    const message =
      res.status === 403 ? 'You don’t have permission to do this.' : res.status === 429 ? 'Too many requests. Please wait a moment and try again.' : (json?.message ?? 'Something went wrong. Please try again.')
    throw new ApiError(message, res.status, json?.errors ?? {})
  }
  return json?.data as T
}

export const api = {
  get: <T>(path: string, query?: Query) => request<T>('GET', path, { query }),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, { body: body ?? {} }),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, { body: body ?? {} }),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, { body: body ?? {} }),
  del: <T>(path: string, body?: unknown) => request<T>('DELETE', path, { body }),
  /** A file from the backend (CSV, PDF…), as a Blob with its suggested name. */
  async file(path: string, query?: Query): Promise<{ blob: Blob; name: string | null }> {
    const res = await request<Response>('GET', path, { query, raw: true })
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? null
    return { blob: await res.blob(), name }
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
