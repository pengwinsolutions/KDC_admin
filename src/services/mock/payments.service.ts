import type { ListParams } from '@/types'
import { DAY, nowIso, nowMs } from '@/lib/clock'
import { ApiError, audit, byId, commit, db, query, respond } from './core'

/** GET /v1/payments */
export const listTransactions = (params: ListParams) =>
  respond(() => query(db().transactions, params, {
    search: ['id', 'patientName', 'title', 'ref', 'gatewayRef', 'method'],
    filter: { window: (r, v) => new Date(r.at).getTime() >= nowMs() - Number(v) * DAY },
  }))

/** GET /v1/payments/stats */
export const getPaymentStats = () =>
  respond(() => {
    const all = db().transactions
    const since = nowMs() - 30 * DAY
    const recent = all.filter((t) => new Date(t.at).getTime() >= since && new Date(t.at).getTime() <= nowMs())
    const sum = (status: string) => recent.filter((t) => t.status === status).reduce((s, t) => s + t.amount, 0)
    const attempts = recent.filter((t) => t.status === 'paid' || t.status === 'failed').length
    return {
      collected: sum('paid'),
      refunded: sum('refunded'),
      pending: sum('pending'),
      failed: recent.filter((t) => t.status === 'failed').length,
      successRate: attempts ? (recent.filter((t) => t.status === 'paid').length / attempts) * 100 : 0,
    }
  })

/** GET /v1/payments/:id */
export const getTransaction = (id: string) => respond(() => byId(db().transactions, id))

/** POST /v1/payments/:id/refund */
export const refundTransaction = (id: string, reason: string, opts: { reverseDoctorEarning?: boolean; amount?: number; refundedSoFar?: number } = {}) =>
  respond(() => {
    const row = byId(db().transactions, id)
    if (row.status !== 'paid' && row.status !== 'partially_refunded') throw new ApiError('Only paid transactions can be refunded.', 409)
    if (opts.reverseDoctorEarning && row.type !== 'Consultation') throw new ApiError('Only consultations have doctor earnings.', 422)
    const refunded = Math.min(row.amount, (row.refundedAmount ?? 0) + (opts.amount ?? row.amount))
    row.status = refunded >= row.amount ? 'refunded' : 'partially_refunded'
    row.refundedAt = nowIso()
    row.refundReason = reason
    row.refundedAmount = refunded
    commit('transactions')
    audit(opts.reverseDoctorEarning ? 'Refunded transaction and reversed doctor earning' : 'Refunded transaction', id)
    return row
  })

/** POST /v1/payments/:id/reconcile */
export const reconcileTransaction = (id: string) =>
  respond(() => {
    const row = byId(db().transactions, id)
    row.status = 'paid'
    row.failureReason = undefined
    commit('transactions')
    audit('Marked transaction as paid after reconciliation', id)
    return row
  })
