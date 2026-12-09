// Admin → Import medicines: the catalogue from a spreadsheet (POST /admin/medicines/import/check,
// POST /admin/medicines/import). Live only.
import { api } from '@/lib/api/http'

/** One sheet row as read (cells as typed; the server validates). */
export interface CatalogueRow {
  row: number
  code?: string | number
  name?: string | number
  generic?: string | number
  salts?: string | number
  brand?: string | number
  manufacturer?: string | number
  pack?: string | number
  strength?: string | number
  dosageForm?: string | number
  unitsPerPack?: string | number
  category?: string | number
  mrp?: string | number
  price?: string | number
  gstRate?: string | number
  hsnCode?: string | number
  schedule?: string | number
  rxRequired?: string | number | boolean
  about?: string | number
  status?: string | number
}

export type CatalogueAction = 'create' | 'update' | 'unchanged' | 'error'

export interface CatalogueCheckedRow {
  row: number
  action: CatalogueAction
  errors: Record<string, string>
  warnings: string[]
  existing: { code: string; name: string; pack: string } | null
  changes: string[]
  category: { name: string; isNew: boolean } | null
}

export interface CatalogueCheck {
  rows: CatalogueCheckedRow[]
  summary: { total: number; create: number; update: number; unchanged: number; errors: number; warnings: number; newCategories: string[] }
}

export interface CatalogueImportResult {
  created: number
  updated: number
  unchanged: number
  categoriesCreated: string[]
}

export const checkCatalogue = (rows: CatalogueRow[], updateExisting: boolean) => api.post<CatalogueCheck>('/admin/medicines/import/check', { rows, updateExisting })
export const importCatalogue = (rows: CatalogueRow[], updateExisting: boolean) => api.post<CatalogueImportResult>('/admin/medicines/import', { rows, updateExisting })
