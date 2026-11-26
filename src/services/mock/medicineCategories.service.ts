import { MEDICINE_CATEGORIES } from '@/mock-data'
import type { MedicineCategory } from '@/types'
import { ApiError, audit, commit, db, respond } from './core'

/** Demo: categories live in memory, seeded from the demo's list (which the medicine forms and filters read). */
let rows: MedicineCategory[] | null = null
const all = (): MedicineCategory[] => (rows ??= MEDICINE_CATEGORIES.map((name, i): MedicineCategory => ({ id: String(i + 1), name, slug: slugify(name), sort: (i + 1) * 10, active: true })))
const slugify = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** The medicine forms and filters read MEDICINE_CATEGORIES: keep it in step (sorted, every category). */
const sync = () => MEDICINE_CATEGORIES.splice(0, MEDICINE_CATEGORIES.length, ...[...all()].sort((a, b) => a.sort - b.sort).map((c) => c.name))

export interface CategoryInput {
  name: string
  slug?: string
  sort?: number
  active?: boolean
}

/** GET /admin/medicine-categories */
export const listCategories = (): Promise<MedicineCategory[]> =>
  respond(() => {
    const counts = new Map<string, number>()
    for (const m of db().medicines) counts.set(m.category, (counts.get(m.category) ?? 0) + 1)
    return [...all()].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name)).map((c) => ({ ...c, medicineCount: counts.get(c.name) ?? 0 }))
  })

function check(input: Partial<CategoryInput>, self?: string) {
  if (input.name !== undefined && all().some((c) => c.id !== self && c.name.toLowerCase() === input.name!.trim().toLowerCase())) throw new ApiError('A category with this name already exists.', 422, { name: ['A category with this name already exists.'] })
}

/** POST /admin/medicine-categories */
export const createCategory = (input: CategoryInput) =>
  respond(() => {
    check(input)
    const list = all()
    const row: MedicineCategory = { id: String(Math.max(0, ...list.map((c) => Number(c.id))) + 1), name: input.name.trim(), slug: input.slug?.trim() || slugify(input.name), sort: input.sort ?? Math.max(0, ...list.map((c) => c.sort)) + 10, active: input.active ?? true }
    list.push(row)
    sync()
    audit('Added medicine category', row.name)
    return row
  })

/** PATCH /admin/medicine-categories/:id */
export const updateCategory = (id: string, input: Partial<CategoryInput>) =>
  respond(() => {
    check(input, id)
    const row = all().find((c) => c.id === id)
    if (!row) throw new ApiError('Category not found.', 404)
    const before = row.name
    if (input.name !== undefined) row.name = input.name.trim()
    if (input.slug) row.slug = input.slug.trim()
    if (input.sort !== undefined) row.sort = input.sort
    if (input.active !== undefined) row.active = input.active
    // Renaming keeps the demo's medicines in that category.
    if (row.name !== before) {
      for (const m of db().medicines) if (m.category === before) m.category = row.name
      commit('medicines')
    }
    sync()
    audit('Updated medicine category', row.name)
    return { ...row }
  })
