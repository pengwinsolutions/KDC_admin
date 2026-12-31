// Admin → Import medicines: the catalogue from a spreadsheet (POST /admin/medicines/import/check,
// POST /admin/medicines/import). Live only.
import { ApiError } from '@/lib/api/errors'
import { api } from '@/lib/api/http'
import { toJpeg } from '@/lib/picture'
import { setMedicinePhoto } from './medicines.service'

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
  existing: { code: string; name: string; pack: string; hasPhoto?: boolean } | null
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
  /** Categories created by this import, with their new ids (older servers don't send it). */
  newCategories?: NewCategory[]
  /** Every imported row's medicine, for its picture (older servers don't send it). */
  medicines?: { row: number; code: string }[]
}

/** A medicine category KDC+ didn't have, created from a file: its new id. */
export interface NewCategory {
  id: number
  name: string
  slug: string
}
/** "Allergy (ID 21), Bone health (ID 22)" */
export const newCategoriesText = (c: NewCategory[]) => c.map((x) => `${x.name} (ID ${x.id})`).join(', ')

export const checkCatalogue = (rows: CatalogueRow[], updateExisting: boolean) => api.post<CatalogueCheck>('/admin/medicines/import/check', { rows, updateExisting })
export const importCatalogue = (rows: CatalogueRow[], updateExisting: boolean) => api.post<CatalogueImportResult>('/admin/medicines/import', { rows, updateExisting })

/**
 * Sends the sheet's pictures, a few at a time. A picture that fails doesn't stop the others: → the rows that failed.
 * Safe to run again with the same file: medicines that already have a picture are left out by the caller.
 */
export async function addPictures(pictures: { row: number; code: string; picture: Blob }[], onDone: (done: number) => void): Promise<number[]> {
  const queue = [...pictures]
  const failed: number[] = []
  let done = 0
  const send = async ({ code, picture }: (typeof pictures)[number]) => {
    const jpeg = await toJpeg(picture)
    for (let attempt = 0; ; attempt++) {
      try {
        return await setMedicinePhoto(code, jpeg)
      } catch (e) {
        // Over the request allowance (counted per minute): wait and send this one again.
        if (!(e instanceof ApiError && e.status === 429) || attempt === 6) throw e
        await new Promise((r) => setTimeout(r, 15_000))
      }
    }
  }
  const worker = async () => {
    for (let p = queue.shift(); p; p = queue.shift()) {
      await send(p).catch(() => failed.push(p!.row))
      onDone(++done)
    }
  }
  await Promise.all([worker(), worker(), worker()])
  return failed.sort((a, b) => a - b)
}

/** What adding a file's unknown medicines did (POST …/auto-add). */
export interface AutoAddResult {
  added: { row: number; code: string; name: string; pack: string; warnings: string[] }[]
  existing: { row: number; code: string; name: string; pack: string }[]
  skipped: { row: number; name: string; reason: string }[]
  newCategories?: NewCategory[]
}

/**
 * The medicines a supplier bill or stock file names that the catalogue lacks: added from the file as it is
 * (blank cells filled in on the safe side, nothing asked). A partner pharmacy's go through its portal and are
 * kept for KDC+ to review; the KDC+ Store's through the admin API (pharmacy.edit).
 */
export const autoAddMedicines = (scope: 'portal' | 'admin', rows: CatalogueRow[], source: 'bill' | 'stock' | 'sheet') =>
  api.post<AutoAddResult>(scope === 'portal' ? '/pharmacy-portal/medicine-requests/auto-add' : '/admin/medicines/auto-add', { rows, source })

/** "Paracetamol 500mg", "Dolo 650 Tab" → strength and form for a new catalogue row (what the name says, nothing guessed). */
export function namedDetails(name: string, pack?: string | null): Pick<CatalogueRow, 'strength' | 'dosageForm' | 'unitsPerPack'> {
  const strength = /(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu|%)\b/i.exec(name)
  const FORMS: Record<string, string> = { tab: 'tablet', cap: 'capsule', syp: 'syrup', susp: 'suspension', inj: 'injection' }
  const form = /\b(tab|tablet|cap|capsule|syrup|syp|susp|suspension|inj|injection|ointment|cream|gel|drops|inhaler|powder|sachet|solution|spray)s?\b/i.exec(`${name} ${pack ?? ''}`)?.[1].toLowerCase()
  const units = /^(\d+)\s*(tab|tablet|cap|capsule)s?$/i.exec((pack ?? '').trim())
  return {
    ...(strength ? { strength: `${strength[1]} ${strength[2].toLowerCase()}` } : {}),
    ...(form ? { dosageForm: FORMS[form] ?? form } : {}),
    ...(units ? { unitsPerPack: Number(units[1]) } : {}),
  }
}
