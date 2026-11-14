import type { ListParams, Paged } from '@/types'

/** The backend's list contract: `?q=&page=&limit=&sort=key:dir&<filter>=value`, at most 100 per page. */
export const MAX_PAGE = 100

export interface ListMapping {
  /** Panel sort key → backend sort key. Keys not listed are sent as they are; `null` drops the sort (not sortable on the server). */
  sort?: Record<string, string | null>
  /** Panel filter key → backend query (rename, translate values, or drop with null). */
  filters?: Record<string, ((value: string) => Record<string, string | undefined> | null) | string | null>
}

export function listQuery(params: ListParams, map: ListMapping = {}): Record<string, string | number | undefined> {
  const out: Record<string, string | number | undefined> = { page: params.page, limit: Math.min(params.pageSize, MAX_PAGE) }
  if (params.q?.trim()) out.q = params.q.trim().slice(0, 100)
  if (params.sort) {
    const key = map.sort && params.sort.key in map.sort ? map.sort[params.sort.key] : params.sort.key
    if (key) out.sort = `${key}:${params.sort.dir}`
  }
  for (const [key, value] of Object.entries(params.filters ?? {})) {
    if (!value) continue
    const rule = map.filters?.[key]
    if (rule === null) continue
    if (typeof rule === 'string') out[rule] = value
    else if (typeof rule === 'function') Object.assign(out, rule(value) ?? {})
    else out[key] = value
  }
  return out
}

/** Maps a backend page to the panel's row type. */
export function mapPage<A, B>(page: Paged<A>, fn: (row: A) => B): Paged<B> {
  return { rows: page.rows.map(fn), total: page.total, page: page.page, pageSize: page.pageSize }
}

/**
 * Every row of a list, page by page (100 at a time). The panel's "Export CSV"
 * asks for everything at once; the server caps a page at 100.
 */
export async function allPages<T>(fetchPage: (page: number, limit: number) => Promise<Paged<T>>, cap = 20_000): Promise<Paged<T>> {
  const first = await fetchPage(1, MAX_PAGE)
  const rows = [...first.rows]
  const pages = Math.ceil(Math.min(first.total, cap) / MAX_PAGE)
  for (let p = 2; p <= pages; p++) rows.push(...(await fetchPage(p, MAX_PAGE)).rows)
  return { rows, total: first.total, page: 1, pageSize: rows.length }
}

/** A list call that transparently pages when the panel asks for more than one server page (exports). */
export function pagedList<T>(params: ListParams, fetchPage: (p: ListParams) => Promise<Paged<T>>): Promise<Paged<T>> {
  if (params.pageSize <= MAX_PAGE) return fetchPage(params)
  return allPages((page, limit) => fetchPage({ ...params, page, pageSize: limit }))
}
