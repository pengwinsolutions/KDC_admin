'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ListParams, Paged, SortDir } from '@/types'

interface Options {
  pageSize?: number
  defaultSort?: { key: string; dir: SortDir }
  fixedFilters?: Record<string, string>
  reloadSignal?: number
}

/** Holds search, filter, sort and page state and drives a paged service function. */
export function useListQuery<T>(fetcher: (p: ListParams) => Promise<Paged<T>>, opts: Options = {}) {
  const [search, setSearchText] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSizeState] = useState(opts.pageSize ?? 25)
  const [sort, setSort] = useState(opts.defaultSort)
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [tick, setTick] = useState(0)
  const [result, setResult] = useState<{ key: string; data: Paged<T> | null; error: string | null } | null>(null)

  const fixedKey = JSON.stringify(opts.fixedFilters ?? {})
  const params = useMemo<ListParams>(
    () => ({ q, page, pageSize, sort, filters: { ...filters, ...(JSON.parse(fixedKey) as Record<string, string>) } }),
    [q, page, pageSize, sort, filters, fixedKey],
  )
  const signal = opts.reloadSignal ?? 0
  const key = `${JSON.stringify(params)}#${tick}#${signal}`

  useEffect(() => {
    let alive = true
    fetcher(params).then(
      (data) => alive && setResult({ key, data, error: null }),
      (e: Error) => alive && setResult({ key, data: null, error: e.message }),
    )
    return () => {
      alive = false
    }
  }, [fetcher, params, key])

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
  const data = result?.data ?? null

  // A deleted last row can strand the view past the end.
  useEffect(() => {
    if (data && !loading && data.rows.length === 0 && data.total > 0 && page > 1) {
      const t = setTimeout(() => setPage(Math.max(1, Math.ceil(data.total / data.pageSize))), 0)
      return () => clearTimeout(t)
    }
  }, [data, loading, page])

  const activeFilters = Object.values(filters).filter(Boolean).length + (q ? 1 : 0)

  return { params, search, setSearch: setSearchText, page, setPage, pageSize, setPageSize, sort, toggleSort, filters, setFilter, clearAll, reload, loading, data, error: loading ? null : (result?.error ?? null), activeFilters, hasResult: result !== null }
}
