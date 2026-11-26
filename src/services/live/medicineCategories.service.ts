import { api } from '@/lib/api/http'
import type { MedicineCategory } from '@/types'
import type { CategoryInput } from '../mock/medicineCategories.service'
import { forgetCategorySlugs } from './medicines.service'
import { MEDICINE_CATEGORIES } from './reference.service'
import { rowsOf } from '../portal/staff'

interface CategoryRow {
  id: number | string
  name: string
  slug: string
  sort: number | null
  active: boolean | number
  /** Medicines in it (the server's name: `items`). */
  items?: number | null
  medicineCount?: number | null
  medicines?: number | null
}

const toCategory = (c: CategoryRow): MedicineCategory => ({
  id: String(c.id),
  name: c.name,
  slug: c.slug,
  sort: Number(c.sort ?? 0),
  active: Boolean(c.active),
  medicineCount: c.items ?? c.medicineCount ?? c.medicines ?? undefined,
})

/** The medicine form and filters read MEDICINE_CATEGORIES (filled at sign-in): keep it in step, and drop the cached name → slug map. */
function refresh(list: MedicineCategory[]) {
  MEDICINE_CATEGORIES.splice(0, MEDICINE_CATEGORIES.length, ...list.map((c) => c.name))
  forgetCategorySlugs()
}

/** GET /admin/medicine-categories (all, active or not), sorted. */
export async function listCategories(): Promise<MedicineCategory[]> {
  const list = rowsOf(await api.get<CategoryRow[] | { rows: CategoryRow[] }>('/admin/medicine-categories'))
    .map(toCategory)
    .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name))
  refresh(list)
  return list
}

const body = (input: Partial<CategoryInput>) => ({
  ...(input.name !== undefined ? { name: input.name.trim() } : {}),
  ...(input.slug?.trim() ? { slug: input.slug.trim() } : {}),
  ...(input.sort !== undefined ? { sort: input.sort } : {}),
  ...(input.active !== undefined ? { active: input.active } : {}),
})

/** POST /admin/medicine-categories {name, slug?, sort?, active?} */
export async function createCategory(input: CategoryInput): Promise<MedicineCategory> {
  const row = toCategory(await api.post<CategoryRow>('/admin/medicine-categories', body(input)))
  forgetCategorySlugs()
  return row
}

/** PATCH /admin/medicine-categories/:id */
export async function updateCategory(id: string, input: Partial<CategoryInput>): Promise<MedicineCategory> {
  const row = toCategory(await api.patch<CategoryRow>(`/admin/medicine-categories/${encodeURIComponent(id)}`, body(input)))
  forgetCategorySlugs()
  return row
}
