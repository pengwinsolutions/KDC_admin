'use client'
import { usePathname, useSearchParams } from 'next/navigation'
import { useMemo } from 'react'

/**
 * The route's dynamic segments, from the address in the browser. `template` is the page's URL
 * pattern without route groups, e.g. '/patients/[id]/edit'. Values are as they appear in the
 * address (still URL-encoded), as Next's own params were.
 */
export function useRouteParams(template: string): Record<string, string> {
  const pathname = usePathname() ?? ''
  return useMemo(() => {
    const parts = pathname.split('/')
    const out: Record<string, string> = {}
    template.split('/').forEach((segment, i) => {
      const m = /^\[(\w+)\]$/.exec(segment)
      if (m) out[m[1]] = parts[i] ?? ''
    })
    return out
  }, [pathname, template])
}

/** The query string as a page's `searchParams` had it: one value, or an array when a key repeats. */
export function useSearchRecord(): Record<string, string | string[] | undefined> {
  const params = useSearchParams()
  return useMemo(() => {
    const out: Record<string, string | string[]> = {}
    for (const key of new Set(params.keys())) {
      const all = params.getAll(key)
      out[key] = all.length > 1 ? all : all[0]
    }
    return out
  }, [params])
}
