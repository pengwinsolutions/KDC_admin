'use client'
import { useCallback, useEffect, useState } from 'react'

interface Result<T> {
  key: string
  data: T | null
  error: string | null
}

/**
 * Loads one resource. `fetcher` must be stable (module scope or useCallback).
 * Loading is derived by comparing the settled key, so changing `key` or calling
 * `reload` never needs a synchronous setState.
 */
export function useResource<T>(fetcher: () => Promise<T>, key = '') {
  const [tick, setTick] = useState(0)
  const [result, setResult] = useState<Result<T> | null>(null)
  const current = `${key}#${tick}`

  useEffect(() => {
    let alive = true
    fetcher().then(
      (data) => alive && setResult({ key: current, data, error: null }),
      (e: Error) => alive && setResult({ key: current, data: null, error: e.message }),
    )
    return () => {
      alive = false
    }
  }, [fetcher, current])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  const loading = result?.key !== current
  return { data: result?.data ?? null, error: loading ? null : (result?.error ?? null), loading, reload }
}
