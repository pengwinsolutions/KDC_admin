import type { BookingStatus, Lab, LabTest, ListParams } from '@/types'
import { nowIso } from '@/lib/clock'
import { audit, byId, commit, db, nextId, query, respond } from './core'

/** GET /v1/labs */
export const listLabs = (params: ListParams) =>
  respond(() => query(db().labs, params, {
    search: ['id', 'name', 'city', 'locality', 'nabl'],
    filter: { homeCollection: (r, v) => String(r.homeCollection) === v },
  }))

export type LabInput = Omit<Lab, 'id' | 'rating' | 'reviews'>

/** POST /v1/labs */
export const createLab = (input: LabInput) =>
  respond(() => {
    const d = db()
    const row: Lab = { ...input, id: `KDC-LB-${nextId('', d.labs).padStart(3, '0')}`, rating: 4.5, reviews: 0 }
    d.labs.unshift(row)
    commit('labs')
    audit('Added lab', row.id)
    return row
  })

/** PATCH /v1/labs/:id */
export const updateLab = (id: string, input: Partial<LabInput>) =>
  respond(() => {
    const row = byId(db().labs, id)
    Object.assign(row, input)
    commit('labs')
    audit('Updated lab', id)
    return row
  })

/** DELETE /v1/labs/:id */
export const deleteLab = (id: string) =>
  respond(() => {
    const d = db()
    d.labs = d.labs.filter((l) => l.id !== id)
    commit('labs')
    audit('Removed lab', id)
    return true
  })

/** GET /v1/labs/stats */
export const getLabStats = () =>
  respond(() => {
    const { labs, bookings } = db()
    const in30 = new Date(new Date(nowIso()).getTime() + 30 * 86_400_000).toISOString()
    return {
      active: labs.filter((l) => l.status === 'active').length,
      nablExpiring: labs.filter((l) => l.status === 'active' && l.nablExpiry <= in30).length,
      inProgress: bookings.filter((b) => ['scheduled', 'sample_collected', 'processing'].includes(b.status)).length,
      reportsReady: bookings.filter((b) => b.status === 'report_ready').length,
    }
  })

/** GET /v1/labs/bookings */
export const listBookings = (params: ListParams) =>
  respond(() => query(db().bookings, params, { search: ['id', 'patientName', 'testName', 'labName'] }))

/** PATCH /v1/labs/bookings/:id/status */
export const setBookingStatus = (id: string, status: BookingStatus, reason?: string) =>
  respond(() => {
    const d = db()
    const row = byId(d.bookings, id)
    row.status = status
    if (status === 'cancelled') {
      row.cancelReason = reason
      const tx = d.transactions.find((t) => t.ref === id && t.status === 'paid')
      if (tx) Object.assign(tx, { status: 'refunded', refundedAt: nowIso(), refundReason: reason })
      commit('transactions')
    }
    commit('bookings')
    audit(`Set booking status to ${status}`, id)
    return row
  })

/** GET /v1/lab-tests */
export const listLabTests = (params: ListParams) =>
  respond(() => query(db().labTests, params, {
    search: ['name', 'short', 'id', 'category'],
    filter: { homeCollection: (r, v) => String(r.homeCollection) === v },
  }))

export type LabTestInput = Omit<LabTest, 'id'> & {
  /** Live only: tube types the agent collects, e.g. "EDTA, SST". */
  sampleTypes?: string
  /** Live only: preparation steps (one per line), what the test covers and who it is for (comma or line separated). */
  prep?: string
  covers?: string
  audience?: string
}

/** POST /v1/lab-tests */
export const createLabTest = (input: LabTestInput) =>
  respond(() => {
    const d = db()
    const row = { ...input, id: `KDC-LT-${nextId('', d.labTests).padStart(3, '0')}` }
    d.labTests.unshift(row)
    commit('labTests')
    audit('Added lab test', row.id)
    return row
  })

/** PATCH /v1/lab-tests/:id */
export const updateLabTest = (id: string, input: Partial<LabTestInput>) =>
  respond(() => {
    const row = byId(db().labTests, id)
    Object.assign(row, input)
    commit('labTests')
    audit('Updated lab test', id)
    return row
  })

/** DELETE /v1/lab-tests/:id */
export const deleteLabTest = (id: string) =>
  respond(() => {
    const d = db()
    d.labTests = d.labTests.filter((t) => t.id !== id)
    commit('labTests')
    audit('Deleted lab test', id)
    return true
  })
