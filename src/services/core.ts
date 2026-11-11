import { seedDatabase, type Database } from '@/mock-data'
import type { ListParams, Paged } from '@/types'
import { useAppStore } from '@/store/app.store'
import { useSessionStore } from '@/store/session.store'
import { nowIso } from '@/lib/clock'

export class ApiError extends Error {
  constructor(message: string, readonly status = 500) {
    super(message)
    this.name = 'ApiError'
  }
}

/** Simulated network: small latency, and rejection when failures are switched on in Settings. */
export async function respond<T>(produce: () => T, ms = 130 + Math.random() * 170): Promise<T> {
  await new Promise((resolve) => setTimeout(resolve, ms))
  if (useAppStore.getState().simulateFailure) throw new ApiError('The server could not complete this request.', 503)
  return produce()
}

/* ------------------------------------------------------------------ Local DB
   Seeded rows never change between loads, so localStorage only keeps what a
   person actually changed: per collection, the rows edited, added and removed. */

type Key = keyof Database
type ArrayKey = { [K in Key]: Database[K] extends unknown[] ? K : never }[Key]
const STORE_PREFIX = 'kdc-admin-db:'

let cache: Database | null = null
const seedJson = new Map<string, Map<string, string>>()

interface Patch {
  changed: Record<string, unknown>
  added: unknown[]
  removed: string[]
}

function rowId(row: unknown) {
  return (row as { id: string }).id
}

export function db(): Database {
  if (cache) return cache
  const seeded = seedDatabase()
  if (typeof localStorage !== 'undefined') {
    for (const key of Object.keys(seeded) as Key[]) {
      const raw = localStorage.getItem(STORE_PREFIX + key)
      if (!raw) continue
      try {
        const saved = JSON.parse(raw)
        if (Array.isArray(seeded[key])) {
          const { changed, added, removed } = saved as Patch
          const rows = (seeded[key] as unknown[]).filter((r) => !removed.includes(rowId(r))).map((r) => changed[rowId(r)] ?? r)
          ;(seeded as Record<Key, unknown>)[key] = [...added, ...rows]
        } else {
          ;(seeded as Record<Key, unknown>)[key] = saved
        }
      } catch {
        localStorage.removeItem(STORE_PREFIX + key)
      }
    }
  }
  cache = seeded
  return cache
}

/** Call after mutating a collection so the change survives a reload. */
export function commit(...keys: Key[]) {
  if (typeof localStorage !== 'undefined') {
    for (const key of keys) {
      try {
        localStorage.setItem(STORE_PREFIX + key, JSON.stringify(Array.isArray(db()[key]) ? diff(key as ArrayKey) : db()[key]))
      } catch {
        // Storage full or blocked: the change still holds for this session.
      }
    }
  }
  useAppStore.getState().bumpData()
}

function diff(key: ArrayKey): Patch {
  if (!seedJson.has(key)) {
    const seedRows = seedDatabase()[key] as unknown[]
    seedJson.set(key, new Map(seedRows.map((r) => [rowId(r), JSON.stringify(r)])))
  }
  const seed = seedJson.get(key)!
  const rows = db()[key] as unknown[]
  const present = new Set(rows.map(rowId))
  const patch: Patch = { changed: {}, added: [], removed: [...seed.keys()].filter((id) => !present.has(id)) }
  for (const row of rows) {
    const id = rowId(row)
    if (!seed.has(id)) patch.added.push(row)
    else if (seed.get(id) !== JSON.stringify(row)) patch.changed[id] = row
  }
  return patch
}

export function resetDb() {
  if (typeof localStorage !== 'undefined') {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(STORE_PREFIX))
      .forEach((k) => localStorage.removeItem(k))
  }
  cache = null
  useAppStore.getState().bumpData()
}

export const actorName = () => useSessionStore.getState().session?.name ?? 'System'

export function audit(action: string, entity: string) {
  const log = db().audit
  log.unshift({ id: `KDC-AU-${Date.now()}${log.length}`, at: nowIso(), actor: actorName(), action, entity })
  commit('audit')
}

export function byId<T extends { id: string }>(rows: T[], id: string): T {
  const row = rows.find((r) => r.id === id)
  if (!row) throw new ApiError('Record not found.', 404)
  return row
}

/* ------------------------------------------------------------------- Queries */

const read = (row: unknown, path: string) => path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], row)

export interface QueryConfig<T> {
  /** Fields matched by the search box. */
  search: (keyof T & string)[]
  /** Custom filters; anything else is compared to the field of the same name. */
  filter?: Record<string, (row: T, value: string) => boolean>
}

export function query<T>(rows: T[], params: ListParams, config: QueryConfig<T>): Paged<T> {
  let out = rows
  const q = params.q?.trim().toLowerCase()
  if (q) out = out.filter((r) => config.search.some((k) => String(r[k] ?? '').toLowerCase().includes(q)))
  for (const [key, value] of Object.entries(params.filters ?? {})) {
    if (!value) continue
    const custom = config.filter?.[key]
    out = out.filter((r) => (custom ? custom(r, value) : String(read(r, key)) === value))
  }
  if (params.sort) {
    const { key, dir } = params.sort
    const factor = dir === 'asc' ? 1 : -1
    out = [...out].sort((a, b) => {
      const x = read(a, key)
      const y = read(b, key)
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * factor
      return String(x ?? '').localeCompare(String(y ?? ''), 'en-IN', { numeric: true }) * factor
    })
  }
  const start = (params.page - 1) * params.pageSize
  return { rows: out.slice(start, start + params.pageSize), total: out.length, page: params.page, pageSize: params.pageSize }
}

export function nextId(prefix: string, rows: { id: string }[]) {
  const max = rows.reduce((m, r) => Math.max(m, Number(r.id.replace(/\D/g, '')) || 0), 0)
  return `${prefix}${max + 1}`
}
