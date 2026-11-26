'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { cachedRead, rememberRead } from '@/lib/api/activity'
import type { ListParams, Paged, SortDir } from '@/types'

interface Options {
  pageSize?: number
  defaultSort?: { key: string; dir: SortDir }
  fixedFilters?: Record<string, string>
  reloadSignal?: number
  /** Filters the list starts with (e.g. from the URL); the person can change them. */
  initialFilters?: Record<string, string>
  /** Search text and page the list starts with (e.g. from the URL). */
  initialSearch?: string
  initialPage?: number
  /** Called when the search, page or filters settle (e.g. to mirror them in the URL). */
  onQueryChange?: (s: { q: string; page: number; filters: Record<string, string>; sort?: { key: string; dir: SortDir } }) => void
}

/** Holds search, filter, sort and page state and drives a paged service function. */
export function useListQuery<T>(fetcher: (p: ListParams) => Promise<Paged<T>>, opts: Options = {}) {
  const [search, setSearchText] = useState(opts.initialSearch ?? '')
  const [q, setQ] = useState(opts.initialSearch ?? '')
  const [page, setPage] = useState(opts.initialPage ?? 1)
  const [pageSize, setPageSizeState] = useState(opts.pageSize ?? 25)
  const [sort, setSort] = useState(opts.defaultSort)
  const [filters, setFilters] = useState<Record<string, string>>(() => opts.initialFilters ?? {})
  const [tick, setTick] = useState(0)
  const [result, setResult] = useState<{ key: string; data: Paged<T> | null; error: string | null } | null>(null)

  const fixedKey = JSON.stringify(opts.fixedFilters ?? {})
  const params = useMemo<ListParams>(
    () => ({ q, page, pageSize, sort, filters: { ...filters, ...(JSON.parse(fixedKey) as Record<string, string>) } }),
    [q, page, pageSize, sort, filters, fixedKey],
  )
  const signal = opts.reloadSignal ?? 0
  const paramsKey = JSON.stringify(params)
  const key = `${paramsKey}#${tick}#${signal}`

  useEffect(() => {
    let alive = true
    fetcher(params).then(
      (data) => {
        if (!alive) return
        rememberRead(fetcher, paramsKey, data)
        setResult({ key, data, error: null })
      },
      (e: Error) => alive && setResult({ key, data: null, error: e.message }),
    )
    return () => {
      alive = false
    }
  }, [fetcher, params, key, paramsKey])

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(search)
      setPage((p) => (search === q ? p : 1))
    }, 220)
    return () => clearTimeout(t)
  }, [search, q])

  const setFilter = useCallback((k: string, v: string) => {
    setFilters((f) => ({ ...f, [k]: v }))
    setPage(1)
  }, [])

  const clearAll = useCallback(() => {
    setSearchText('')
    setQ('')
    setFilters({})
    setPage(1)
  }, [])

  const toggleSort = useCallback((k: string) => {
    setSort((s) => {
      if (s?.key !== k) return { key: k, dir: 'asc' }
      if (s.dir === 'asc') return { key: k, dir: 'desc' }
      return undefined
    })
    setPage(1)
  }, [])

  const setPageSize = useCallback((n: number) => {
    setPageSizeState(n)
    setPage(1)
  }, [])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  const loading = result?.key !== key
  // This page of the list was seen earlier in this tab: show it at once while it refreshes.
  const remembered = loading && !result?.key.startsWith(`${paramsKey}#`) ? cachedRead<Paged<T>>(fetcher, paramsKey) : undefined
  const data = remembered ?? result?.data ?? null

  // A deleted last row can strand the view past the end.
  useEffect(() => {
    if (data && !loading && data.rows.length === 0 && data.total > 0 && page > 1) {
      const t = setTimeout(() => setPage(Math.max(1, Math.ceil(data.total / data.pageSize))), 0)
      return () => clearTimeout(t)
    }
  }, [data, loading, page])

  const onQueryChange = opts.onQueryChange
  useEffect(() => {
    onQueryChange?.({ q, page, filters, sort })
  }, [onQueryChange, q, page, filters, sort])

  const activeFilters = Object.values(filters).filter(Boolean).length + (q ? 1 : 0)

  return { params, search, setSearch: setSearchText, page, setPage, pageSize, setPageSize, sort, toggleSort, filters, setFilter, clearAll, reload, loading, data, error: loading ? null : (result?.error ?? null), activeFilters, hasResult: result !== null || remembered !== undefined, /** `data` is the copy from an earlier visit, being refreshed. */ remembered: remembered !== undefined }
}
