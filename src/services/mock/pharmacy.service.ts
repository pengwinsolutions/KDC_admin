import type { ListParams, OrderStatus, Pharmacy } from '@/types'
import { nowIso } from '@/lib/clock'
import { ApiError, audit, byId, commit, db, nextId, query, respond } from './core'

const FLOW: OrderStatus[] = ['placed', 'confirmed', 'packed', 'out_for_delivery', 'delivered']
export const nextOrderStatus = (s: OrderStatus): OrderStatus | null => {
  const i = FLOW.indexOf(s)
  return i >= 0 && i < FLOW.length - 1 ? FLOW[i + 1] : null
}

/** GET /v1/pharmacy/orders */
export const listOrders = (params: ListParams) =>
  respond(() => query(db().orders, params, {
    search: ['id', 'patientName', 'pharmacyName'],
    filter: { rx: (r, v) => (v === 'pending' ? r.rxRequired && !r.rxVerified : r.rxRequired === (v === 'required')) },
  }))

/** GET /v1/pharmacy/stats */
export const getPharmacyStats = () =>
  respond(() => {
    const { orders, pharmacies } = db()
    return {
      active: orders.filter((o) => ['placed', 'confirmed', 'packed', 'out_for_delivery'].includes(o.status)).length,
      rxPending: orders.filter((o) => o.rxRequired && !o.rxVerified).length,
      delivered: orders.filter((o) => o.status === 'delivered').length,
      partners: pharmacies.filter((p) => p.status === 'active').length,
    }
  })

/** POST /v1/pharmacy/orders/:id/advance */
/** `details`: live only (the partner pharmacy when confirming, the rider when sending out); the demo assigns them itself. */
export const advanceOrder = (id: string, details: { pharmacyCode?: string; riderName?: string; riderMobile?: string } = {}) =>
  respond(() => {
    void details
    const row = byId(db().orders, id)
    if (row.rxRequired && !row.rxVerified) throw new ApiError('Verify the prescription before moving this order on.', 422)
    const next = nextOrderStatus(row.status)
    if (!next) throw new ApiError('This order cannot move any further.', 409)
    row.status = next
    if (next === 'out_for_delivery') row.rider = row.rider ?? 'Suresh K.'
    commit('orders')
    audit(`Moved order to ${next}`, id)
    return row
  })

/** POST /v1/pharmacy/orders/:id/verify-prescription */
export const verifyPrescription = (id: string) =>
  respond(() => {
    const row = byId(db().orders, id)
    row.rxVerified = true
    commit('orders')
    audit('Verified prescription', id)
    return row
  })

/** POST /v1/pharmacy/orders/:id/cancel */
export const cancelOrder = (id: string, reason: string) =>
  respond(() => {
    const d = db()
    const row = byId(d.orders, id)
    row.status = 'cancelled'
    row.cancelReason = reason
    const tx = d.transactions.find((t) => t.ref === id && t.status === 'paid')
    if (tx) Object.assign(tx, { status: 'refunded', refundedAt: nowIso(), refundReason: reason })
    commit('orders', 'transactions')
    audit('Cancelled order', id)
    return row
  })

/** GET /v1/pharmacy/partners */
export const listPharmacies = (params: ListParams) =>
  respond(() => query(db().pharmacies, params, { search: ['id', 'name', 'city', 'licence', 'gstin'] }))

export type PharmacyInput = Omit<Pharmacy, 'id' | 'rating'>

/** POST /v1/pharmacy/partners */
export const createPharmacy = (input: PharmacyInput) =>
  respond(() => {
    const d = db()
    const row: Pharmacy = { ...input, id: nextId('KDC-PS-', d.pharmacies), rating: 4.5 }
    d.pharmacies.unshift(row)
    commit('pharmacies')
    audit('Added pharmacy partner', row.id)
    return row
  })

/** PATCH /v1/pharmacy/partners/:id */
export const updatePharmacy = (id: string, input: Partial<PharmacyInput>) =>
  respond(() => {
    const row = byId(db().pharmacies, id)
    Object.assign(row, input)
    commit('pharmacies')
    audit('Updated pharmacy partner', id)
    return row
  })

/** DELETE /v1/pharmacy/partners/:id */
export const deletePharmacy = (id: string) =>
  respond(() => {
    const d = db()
    d.pharmacies = d.pharmacies.filter((p) => p.id !== id)
    commit('pharmacies')
    audit('Removed pharmacy partner', id)
    return true
  })
