import type { ListParams, Medicine } from '@/types'
import { toDataUrl } from '@/lib/picture'
import { audit, byId, commit, db, nextId, query, respond } from './core'

/** GET /v1/medicines */
export const listMedicines = (params: ListParams) =>
  respond(() => query(db().medicines, params, {
    search: ['name', 'generic', 'brand', 'id'],
    filter: {
      rx: (r, v) => r.rx === (v === 'rx'),
      stock: (r, v) => (v === 'out' ? r.stock === 0 : v === 'low' ? r.stock > 0 && r.stock < 30 : r.stock >= 30),
    },
  }))

/**
 * The active ingredients (salts) read from a composition ("Telmisartan 40 mg + Amlodipine 5 mg"):
 * each part, without its strength. The medicine form's starting suggestion.
 */
export function saltsFrom(generic: string): string[] {
  const salts = generic
    .split(/\s*\+\s*|,\s*/)
    .map((part) => part.replace(/\s*\(?\d[\d.,]*\s*(mg|mcg|µg|g|ml|iu|%|units?)\b.*$/i, '').trim())
    .filter((s) => s.length >= 2)
    .map((s) => s.slice(0, 60))
  return [...new Set(salts)].slice(0, 10)
}

/** GET /v1/medicines/:id */
export const getMedicine = (id: string) => respond(() => ({ ...byId(db().medicines, id) }))

/** Stock isn't edited here: it is the total the partner pharmacies hold (derived on the server). */
export type MedicineInput = Omit<Medicine, 'id' | 'stock'>

/** POST /v1/medicines */
export const createMedicine = (input: MedicineInput) =>
  respond(() => {
    const d = db()
    const row: Medicine = { ...input, stock: 0, id: `KDC-MD-${nextId('', d.medicines).padStart(4, '0')}` }
    d.medicines.unshift(row)
    commit('medicines')
    audit('Added medicine', row.id)
    return row
  })

/** PATCH /v1/medicines/:id */
export const updateMedicine = (id: string, input: Partial<MedicineInput>) =>
  respond(() => {
    const row = byId(db().medicines, id)
    Object.assign(row, input)
    commit('medicines')
    audit('Updated medicine', id)
    return row
  })

/** POST /v1/medicines/:id/photo, or DELETE with null */
export const setMedicinePhoto = async (id: string, photo: Blob | null): Promise<Medicine> => updateMedicine(id, { photoUrl: photo && (await toDataUrl(photo)) })

/** DELETE /v1/medicines/:id */
export const deleteMedicine = (id: string) =>
  respond(() => {
    const d = db()
    d.medicines = d.medicines.filter((m) => m.id !== id)
    commit('medicines')
    audit('Deleted medicine', id)
    return true
  })
