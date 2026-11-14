import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { ListParams, Medicine, Paged } from '@/types'
import type { MedicineInput } from '../mock/medicines.service'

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
}

const toMedicine = (m: MedicineRow): Medicine => ({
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

/** Category names (what the panel shows) → slugs (what the server takes). */
let categories: Promise<Map<string, string>> | null = null
function categorySlugs(): Promise<Map<string, string>> {
  categories ??= api
    .get<{ name: string; slug: string }[]>('/public/medicine-categories')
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

/**
 * The server needs the active ingredients (salts) for search and the allergy check.
 * The panel's form has only the composition ("Telmisartan 40 mg + Amlodipine 5 mg"),
 * so the ingredients are read from it: each part, without its strength.
 */
export function saltsFrom(generic: string): string[] {
  const salts = generic
    .split(/\s*\+\s*|,\s*/)
    .map((part) => part.replace(/\s*\(?\d[\d.,]*\s*(mg|mcg|µg|g|ml|iu|%|units?)\b.*$/i, '').trim())
    .filter((s) => s.length >= 2)
    .map((s) => s.slice(0, 60))
  return [...new Set(salts)].slice(0, 10)
}

/** GET /admin/medicines */
export function listMedicines(params: ListParams): Promise<Paged<Medicine>> {
  return pagedList(params, async (p) => {
    const query = listQuery(p, { sort: { stock: 'stockQty', brand: null, category: null, mrp: null, status: null }, filters: { category: null } })
    const category = p.filters?.category
    if (category) query.category = await slugOf(category)
    return mapPage(await api.get<Paged<MedicineRow>>('/admin/medicines', query), toMedicine)
  })
}

async function body(input: Partial<MedicineInput>) {
  const out: Record<string, unknown> = {}
  if (input.name !== undefined) out.name = input.name
  if (input.generic !== undefined) {
    out.generic = input.generic
    out.salts = saltsFrom(input.generic)
  }
  if (input.brand !== undefined) out.brand = input.brand
  if (input.pack !== undefined) out.pack = input.pack
  if (input.mrp !== undefined) out.mrp = Number(input.mrp)
  if (input.price !== undefined) out.price = Number(input.price)
  if (input.rx !== undefined) out.rxRequired = input.rx
  if (input.stock !== undefined) out.stockQty = Number(input.stock)
  if (input.status !== undefined) out.status = input.status
  if (input.category !== undefined) out.category = await slugOf(input.category)
  return out
}

/** POST /admin/medicines */
export async function createMedicine(input: MedicineInput): Promise<Medicine> {
  return toMedicine(await api.post<MedicineRow>('/admin/medicines', await body(input)))
}

/** PATCH /admin/medicines/:code */
export async function updateMedicine(id: string, input: Partial<MedicineInput>): Promise<Medicine> {
  return toMedicine(await api.patch<MedicineRow>(`/admin/medicines/${encodeURIComponent(id)}`, await body(input)))
}

/** DELETE /admin/medicines/:code. A medicine that was ever ordered is kept as discontinued so past orders stay readable. */
export async function deleteMedicine(id: string): Promise<boolean> {
  await api.del(`/admin/medicines/${encodeURIComponent(id)}`)
  return true
}

/** POST /admin/medicines/bulk-stock (at most 200 at a time). */
export async function setStockBulk(ids: string[], stock: number): Promise<boolean> {
  for (let i = 0; i < ids.length; i += 200) await api.post('/admin/medicines/bulk-stock', { codes: ids.slice(i, i + 200), stockQty: stock })
  return true
}
