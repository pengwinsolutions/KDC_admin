import type { ListParams, Medicine } from '@/types'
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

export type MedicineInput = Omit<Medicine, 'id'>

/** POST /v1/medicines */
export const createMedicine = (input: MedicineInput) =>
  respond(() => {
    const d = db()
    const row = { ...input, id: `KDC-MD-${nextId('', d.medicines).padStart(4, '0')}` }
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

/** DELETE /v1/medicines/:id */
export const deleteMedicine = (id: string) =>
  respond(() => {
    const d = db()
    d.medicines = d.medicines.filter((m) => m.id !== id)
    commit('medicines')
    audit('Deleted medicine', id)
    return true
  })

/** POST /v1/medicines/bulk-stock */
export const setStockBulk = (ids: string[], stock: number) =>
  respond(() => {
    const d = db()
    for (const id of ids) byId(d.medicines, id).stock = stock
    commit('medicines')
    audit(`Set stock to ${stock}`, `${ids.length} medicines`)
    return true
  })
