// Opening stock from a spreadsheet (POST {base}/stock-imports/check, POST {base}/stock-imports,
// GET {base}/stock-imports): the Partner portal and the KDC+ Store. Live only.
import { api } from '@/lib/api/http'
import type { Paged } from '@/types'
import type { StoreApiBase } from './inventory'

/** One sheet row as read, before matching (anything may be missing). */
export interface StockImportRow {
  row: number
  medicineCode: string | null
  name: string | null
  pack: string | null
  batchNo: string | null
  mfgDate: string | null
  expiryDate: string | null
  qty: number | null
  purchaseRate: number | null
  gstRate: number | null
  mrp: number | null
  rackLocation: string | null
}

/** A matched, complete row as the server will import it. */
export interface StockImportLine {
  row: number
  medicineCode: string
  batchNo: string
  mfgDate: string | null
  expiryDate: string
  qty: number
  purchaseRate: number
  gstRate: number
  mrp: number
  rackLocation: string | null
}

export interface MatchedMedicine {
  code: string
  name: string
  pack: string
  strength: string | null
}

export type RowStatus = 'ok' | 'warning' | 'error'

export interface CheckedRow {
  row: number
  status: RowStatus
  match: 'code' | 'name' | 'similar' | null
  medicine: MatchedMedicine | null
  candidates: MatchedMedicine[]
  line: StockImportLine | null
  errors: Record<string, string>
  warnings: string[]
}

export interface ImportResult {
  code: string
  lines: number
  newBatches: number
  packs: number
  value: number
  medicines: number
}

export interface StockImport {
  code: string
  fileName: string | null
  lines: number
  newBatches: number
  packs: number
  value: number | null
  createdBy: string | null
  createdAt: string
}

/**
 * The server finds a repeated medicine + batch within one check request only: this marks the later
 * rows of one across requests (or after a single row was checked again) as errors, as the server would.
 */
export function markRepeats(rows: CheckedRow[]): CheckedRow[] {
  const seen = new Map<string, number>()
  return rows.map((c) => {
    if (!c.line) return c
    const key = `${c.line.medicineCode}:${c.line.batchNo.toUpperCase()}`
    const first = seen.get(key)
    if (first === undefined) {
      seen.set(key, c.row)
      return c
    }
    return { ...c, status: 'error', line: null, errors: { ...c.errors, batchNo: `Same medicine and batch as row ${first}: combine them into one row` } }
  })
}

/** Rows per check request, and lines per import (the server takes up to 2,000). */
const CHECK_CHUNK = 1000
export const IMPORT_CHUNK = 2000

export function stockImportsApi(base: StoreApiBase) {
  return {
    /** Checks all rows (in parts), changing nothing. */
    async check(rows: StockImportRow[], onProgress?: (done: number) => void): Promise<CheckedRow[]> {
      const out: CheckedRow[] = []
      for (let i = 0; i < rows.length; i += CHECK_CHUNK) {
        const part = rows.slice(i, i + CHECK_CHUNK)
        const r = await api.post<{ rows: CheckedRow[] }>(`${base}/stock-imports/check`, { rows: part })
        out.push(...r.rows)
        onProgress?.(Math.min(rows.length, i + CHECK_CHUNK))
      }
      return markRepeats(out)
    },
    importLines: (body: { fileName: string | null; fileHash: string | null; allowDuplicate?: boolean; lines: StockImportLine[] }) => api.post<ImportResult>(`${base}/stock-imports`, body),
    list: (page = 1, limit = 10) => api.get<Paged<StockImport>>(`${base}/stock-imports`, { page, limit }),
  }
}
export type StockImportsApi = ReturnType<typeof stockImportsApi>

export const PORTAL_STOCK_IMPORTS = stockImportsApi('/pharmacy-portal')
export const STORE_STOCK_IMPORTS = stockImportsApi('/admin/store')
