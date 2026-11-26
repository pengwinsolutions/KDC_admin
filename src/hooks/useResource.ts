'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { cachedRead, rememberRead } from '@/lib/api/activity'

interface Result<T> {
  key: string
  data: T | null
  error: string | null
  errorStatus: number | null
  refreshError: string | null
}

export interface ResourceOptions {
  /**
   * After the first good load, a failed reload of the same `key` keeps showing the
   * last good data: `error` stays null and `refreshError` says what went wrong, so a
   * screen can show "Couldn't refresh · Retry" instead of losing what it had.
   */
  keepOnError?: boolean
}

/**
 * Loads one resource. `fetcher` must be stable (module scope or useCallback).
 * Loading is derived by comparing the settled key, so changing `key` or calling
 * `reload` never needs a synchronous setState.
 *
 * A screen opened again in this tab shows its last answer at once (`data` is set
 * while `loading` is still true) and swaps in the fresh one when it arrives; see
 * lib/api/activity.ts for when those copies are dropped.
 */
export function useResource<T>(fetcher: () => Promise<T>, key = '', options: ResourceOptions = {}) {
  const [tick, setTick] = useState(0)
  const [result, setResult] = useState<Result<T> | null>(null)
  const good = useRef<{ key: string; data: T } | null>(null)
  const keep = Boolean(options.keepOnError)
  const current = `${key}#${tick}`

  useEffect(() => {
    let alive = true
    fetcher().then(
      (data) => {
        if (!alive) return
        good.current = { key, data }
        rememberRead(fetcher, key, data)
        setResult({ key: current, data, error: null, errorStatus: null, refreshError: null })
      },
      (e: Error & { status?: number }) => {
        if (!alive) return
        const last = keep && good.current?.key === key ? good.current : null
        setResult(
          last
            ? { key: current, data: last.data, error: null, errorStatus: null, refreshError: e.message }
            : { key: current, data: null, error: e.message, errorStatus: typeof e.status === 'number' ? e.status : null, refreshError: null },
        )
      },
    )
    return () => {
      alive = false
    }
  }, [fetcher, current, key, keep])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  const loading = result?.key !== current
  // Nothing settled for this key yet: the copy remembered from the last visit, if any.
  const remembered = loading && !result?.key.startsWith(`${key}#`) ? cachedRead<T>(fetcher, key) : undefined
  return {
    data: remembered ?? result?.data ?? null,
    error: loading ? null : (result?.error ?? null),
    /** The HTTP status of `error` (404: it doesn't exist), when the server answered. */
    errorStatus: loading ? null : (result?.errorStatus ?? null),
    /** With `keepOnError`: the last reload failed; `data` is the last good copy. */
    refreshError: result?.refreshError ?? null,
    loading,
    reload,
  }
}
