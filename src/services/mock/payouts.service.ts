import type { ListParams, Payout, PayoutStatus } from '@/types'
import { DAY, nowIso } from '@/lib/clock'
import { ApiError, audit, byId, commit, db, nextId, query, respond } from './core'

/** GET /v1/payouts */
export const listPayouts = (params: ListParams) =>
  respond(() => query(db().payouts, params, { search: ['id', 'doctorName', 'utr', 'specialty'] }))

export const listPayoutCycles = () =>
  respond(() => [...new Set(db().payouts.map((p) => p.cycle))].sort().reverse())

/** GET /v1/payouts/stats */
export const getPayoutStats = () =>
  respond(() => {
    const rows = db().payouts
    const sum = (s: PayoutStatus) => rows.filter((p) => p.status === s).reduce((n, p) => n + p.net, 0)
    const n = (s: PayoutStatus) => rows.filter((p) => p.status === s).length
    return { scheduled: sum('scheduled'), scheduledCount: n('scheduled'), failed: n('failed'), onHold: n('on_hold'), paid: sum('paid'), tds: rows.filter((p) => p.status === 'paid').reduce((a, p) => a + p.tds, 0) }
  })

const utr = (id: string) => `KDCN${id.replace(/\D/g, '')}${Date.now().toString().slice(-6)}`

function release(row: Payout) {
  if (!['scheduled', 'failed', 'on_hold', 'processing'].includes(row.status)) throw new ApiError(`${row.id} is already ${row.status}.`, 409)
  row.status = 'paid'
  row.utr = utr(row.id)
  row.paidAt = nowIso()
  row.note = undefined
}

/** POST /v1/payouts/:id/release */
export const releasePayout = (id: string) =>
  respond(() => {
    const row = byId(db().payouts, id)
    release(row)
    commit('payouts')
    audit('Released payout', id)
    return row
  })

/** POST /v1/payouts/bulk-release */
export const releasePayouts = (ids: string[]) =>
  respond(() => {
    const d = db()
    for (const id of ids) release(byId(d.payouts, id))
    commit('payouts')
    audit(`Released ${ids.length} payouts`, 'Bulk release')
    return { released: ids.length, skipped: [] as string[] }
  })

/** POST /v1/payouts/:id/hold */
/** POST /v1/payouts/:id/paid: the bank confirmed the transfer (demo: any reference). */
export const markPayoutPaid = (id: string, utr: string) =>
  respond(() => {
    const row = byId(db().payouts, id)
    if (row.status !== 'processing') throw new ApiError('Only a payout being processed can be marked paid.', 409)
    row.status = 'paid'
    row.utr = utr
    commit('payouts')
    audit('Marked payout paid', id)
    return row
  })

/** POST /v1/payouts/:id/failed: the bank returned the transfer. */
export const markPayoutFailed = (id: string, reason: string) =>
  respond(() => {
    const row = byId(db().payouts, id)
    if (row.status !== 'processing') throw new ApiError('Only a payout being processed can fail.', 409)
    row.status = 'failed'
    row.note = reason
    commit('payouts')
    audit('Payout failed', id)
    return row
  })

export const holdPayout = (id: string, note: string) =>
  respond(() => {
    const row = byId(db().payouts, id)
    if (row.status === 'paid') throw new ApiError('A paid payout cannot be held.', 409)
    row.status = 'on_hold'
    row.note = note
    commit('payouts')
    audit('Held payout', id)
    return row
  })

/** GET /v1/payouts/:id/bank-details (demo: a made-up account number ending in the masked digits). */
export const getPayoutBankDetails = (id: string) =>
  respond(() => {
    const row = byId(db().payouts, id)
    const last4 = /(\d{4})\s*$/.exec(row.bank)?.[1] ?? '0000'
    audit('Viewed payout bank account', id)
    return { holder: row.doctorName, accountNumber: `50100${String(row.id.replace(/\D/g, '')).padStart(7, '0')}${last4}`, ifsc: row.ifsc, bankName: row.bank.replace(/\s*•+\s*\d*$/, '') || null, branch: null as string | null }
  })

/** POST /v1/payouts/cycles — builds the next weekly batch from doctors with an open scheduled run. */
export const runPayoutCycle = () =>
  respond(() => {
    const d = db()
    const latest = [...new Set(d.payouts.map((p) => p.cycle))].sort().reverse()[0]
    const cycle = new Date(new Date(latest).getTime() + 7 * DAY).toISOString()
    const previous = d.payouts.filter((p) => p.cycle === latest).slice(0, 18)
    if (!previous.length) throw new ApiError('Nothing to build a new cycle from.', 409)
    let n = Number(nextId('', d.payouts))
    for (const p of [...previous].reverse()) {
      const gross = Math.round(p.gross * 0.92)
      const commission = Math.round(gross * (p.commission / Math.max(p.gross, 1)))
      const tds = Math.round((gross - commission) * (d.settings.tdsRate / 100))
      d.payouts.unshift({ ...p, id: `KDC-PO-${n++}`, cycle, gross, commission, tds, net: gross - commission - tds, status: 'scheduled', utr: undefined, paidAt: undefined, note: undefined })
    }
    commit('payouts')
    audit('Generated payout cycle', cycle.slice(0, 10))
    return { cycle, count: previous.length }
  })
