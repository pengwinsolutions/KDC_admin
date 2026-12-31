import { api, request } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { ListParams, Medicine, Paged } from '@/types'
import { photoSrc } from '../portal/patient-consult'
import { saltsFrom, type MedicineInput } from '../mock/medicines.service'

export { saltsFrom }

/** GET /admin/medicines row. */
interface MedicineRow {
  id: string
  name: string
  generic: string
  salts: string[]
  brand: string
  pack: string
  mrp: number
  price: number
  rxRequired: boolean
  stockQty: number
  status: Medicine['status']
  category: { name: string; slug: string }
  hsnCode?: string | null
  gstRate?: number | string | null
  dosageForm?: Medicine['dosageForm']
  unitsPerPack?: number | null
  schedule?: Medicine['schedule']
  manufacturer?: string | null
  strength?: string | null
  photoUrl?: string | null
  /** GET /admin/medicines/:code only. */
  about?: string | null
  sideEffects?: string[] | null
}

const toMedicine = (m: MedicineRow): Medicine => ({
  hsnCode: m.hsnCode ?? null,
  gstRate: m.gstRate === null || m.gstRate === undefined ? null : Number(m.gstRate),
  dosageForm: m.dosageForm ?? null,
  unitsPerPack: m.unitsPerPack ?? null,
  schedule: m.schedule ?? null,
  manufacturer: m.manufacturer ?? null,
  salts: m.salts ?? [],
  photoUrl: photoSrc(m.photoUrl),
  strength: m.strength ?? null,
  ...(m.about !== undefined ? { about: m.about ?? null } : {}),
  ...(m.sideEffects !== undefined ? { sideEffects: m.sideEffects ?? [] } : {}),
  id: m.id,
  name: m.name,
  generic: m.generic,
  brand: m.brand,
  pack: m.pack,
  mrp: m.mrp,
  price: m.price,
  rx: m.rxRequired,
  stock: m.stockQty,
  category: m.category.name,
  status: m.status,
})

/** Category names (what the panel shows) → slugs (what the server takes). The admin list includes inactive ones. */
let categories: Promise<Map<string, string>> | null = null
function categorySlugs(): Promise<Map<string, string>> {
  categories ??= api
    .get<{ name: string; slug: string }[] | { rows: { name: string; slug: string }[] }>('/admin/medicine-categories')
    .then((r) => (Array.isArray(r) ? r : r.rows))
    .catch(() => api.get<{ name: string; slug: string }[]>('/public/medicine-categories'))
    .then((rows) => new Map(rows.map((c) => [c.name, c.slug])))
    .catch((e) => {
      categories = null
      throw e
    })
  return categories
}
async function slugOf(name: string): Promise<string> {
  const slug = (await categorySlugs()).get(name)
  if (!slug) throw new ApiError(`Unknown category “${name}”.`, 422, { category: ['Unknown category'] })
  return slug
}

/** GET /admin/medicines */
export function listMedicines(params: ListParams): Promise<Paged<Medicine>> {
  return pagedList(params, async (p) => {
    const query = listQuery(p, { sort: { stock: 'stockQty' }, filters: { category: null } })
    const category = p.filters?.category
    if (category) query.category = await slugOf(category)
    return mapPage(await api.get<Paged<MedicineRow>>('/admin/medicines', query), toMedicine)
  })
}

async function body(input: Partial<MedicineInput>) {
  const out: Record<string, unknown> = {}
  if (input.name !== undefined) out.name = input.name
  if (input.generic !== undefined) out.generic = input.generic
  // Sent only as the form gives them (never an empty list: that would wipe the allergy check's ingredients).
  if (input.salts?.length) out.salts = input.salts
  if (input.strength !== undefined) out.strength = String(input.strength ?? '').trim()
  if (input.about !== undefined) out.about = String(input.about ?? '').trim()
  if (input.sideEffects !== undefined) out.sideEffects = input.sideEffects
  if (input.brand !== undefined) out.brand = input.brand
  if (input.pack !== undefined) out.pack = input.pack
  if (input.mrp !== undefined) out.mrp = Number(input.mrp)
  if (input.price !== undefined) out.price = Number(input.price)
  if (input.rx !== undefined) out.rxRequired = input.rx
  // Stock is derived from the partner pharmacies' batches now: never sent.
  if (input.status !== undefined) out.status = input.status
  if (input.category !== undefined) out.category = await slugOf(input.category)
  // Catalogue (tax) fields: blank clears the value.
  const text = (v: unknown) => (v === undefined ? undefined : String(v ?? '').trim() || null)
  const numeric = (v: unknown) => (v === undefined ? undefined : v === null || String(v).trim() === '' ? null : Number(v))
  const extra: Record<string, unknown> = {
    hsnCode: text(input.hsnCode),
    gstRate: numeric(input.gstRate),
    dosageForm: text(input.dosageForm),
    unitsPerPack: numeric(input.unitsPerPack),
    schedule: text(input.schedule),
    manufacturer: text(input.manufacturer),
  }
  for (const [k, v] of Object.entries(extra)) if (v !== undefined) out[k] = v
  return out
}

/** GET /admin/medicines/:code: the row plus the product page text (about, side effects). */
export async function getMedicine(id: string): Promise<Medicine> {
  return toMedicine(await api.get<MedicineRow>(`/admin/medicines/${encodeURIComponent(id)}`))
}

/** POST /admin/medicines */
export async function createMedicine(input: MedicineInput): Promise<Medicine> {
  return toMedicine(await api.post<MedicineRow>('/admin/medicines', await body(input)))
}

/** PATCH /admin/medicines/:code */
export async function updateMedicine(id: string, input: Partial<MedicineInput>): Promise<Medicine> {
  return toMedicine(await api.patch<MedicineRow>(`/admin/medicines/${encodeURIComponent(id)}`, await body(input)))
}

/** POST /admin/medicines/:code/photo (multipart: file), or DELETE with null. */
export async function setMedicinePhoto(id: string, photo: Blob | null): Promise<Medicine> {
  const path = `/admin/medicines/${encodeURIComponent(id)}/photo`
  if (!photo) return toMedicine(await api.del<MedicineRow>(path))
  const form = new FormData()
  form.set('file', photo, 'medicine.jpg')
  return toMedicine(await request<MedicineRow>('POST', path, { body: form }))
}

/** DELETE /admin/medicines/:code. A medicine that was ever ordered is kept as discontinued so past orders stay readable. */
export async function deleteMedicine(id: string): Promise<boolean> {
  await api.del(`/admin/medicines/${encodeURIComponent(id)}`)
  return true
}

/** After categories change: the next lookup reloads names → slugs. */
export function forgetCategorySlugs() {
  categories = null
}
