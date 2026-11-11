import type { CommissionLedgerRow, CommissionRule, ListParams } from '@/types'
import { DAY, nowMs } from '@/lib/clock'
import { ApiError, audit, byId, commit, db, nextId, query, respond } from './core'

/** GET /v1/commissions/rules */
export const listRules = (params: ListParams) =>
  respond(() => query(db().commissionRules, params, { search: ['id', 'name', 'scope'] }))

export type RuleInput = Omit<CommissionRule, 'id' | 'isDefault'>

/** POST /v1/commissions/rules */
export const createRule = (input: RuleInput) =>
  respond(() => {
    const d = db()
    const row: CommissionRule = { ...input, id: nextId('KDC-CR-', d.commissionRules) }
    d.commissionRules.push(row)
    commit('commissionRules')
    audit('Created commission rule', row.id)
    return row
  })

/** PATCH /v1/commissions/rules/:id */
export const updateRule = (id: string, input: Partial<RuleInput>) =>
  respond(() => {
    const row = byId(db().commissionRules, id)
    Object.assign(row, input)
    commit('commissionRules')
    audit('Updated commission rule', id)
    return row
  })

/** DELETE /v1/commissions/rules/:id */
export const deleteRule = (id: string) =>
  respond(() => {
    const d = db()
    if (byId(d.commissionRules, id).isDefault) throw new ApiError('Default rules can be changed but not deleted.', 409)
    d.commissionRules = d.commissionRules.filter((r) => r.id !== id)
    commit('commissionRules')
    audit('Deleted commission rule', id)
    return true
  })

function ledger(): CommissionLedgerRow[] {
  const d = db()
  const doctors = new Map(d.doctors.map((x) => [x.id, x]))
  const since = nowMs() - 60 * DAY
  const pharmacies = new Map(d.pharmacies.map((x) => [x.id, x]))
  const labs = new Map(d.labs.map((x) => [x.id, x]))
  const rows: CommissionLedgerRow[] = []
  const add = (at: string, stream: CommissionLedgerRow['stream'], counterparty: string, ref: string, gross: number, rate: number) => {
    const commission = Math.round((gross * rate) / 100)
    rows.push({ id: `${stream}-${ref}`, at, stream, counterparty, ref, gross, rate, commission, net: gross - commission })
  }
  for (const a of d.appointments) {
    if (a.status === 'completed' && new Date(a.scheduledAt).getTime() >= since) add(a.scheduledAt, 'consultation', a.doctorName, a.id, a.fee, doctors.get(a.doctorId)?.commissionPct ?? d.settings.defaultCommission)
  }
  for (const o of d.orders) {
    if (o.status === 'delivered' && new Date(o.placedAt).getTime() >= since) add(o.placedAt, 'pharmacy', o.pharmacyName, o.id, o.subtotal, pharmacies.get(o.pharmacyId)?.commissionPct ?? 8)
  }
  for (const b of d.bookings) {
    if (b.status === 'report_ready' && new Date(b.slotAt).getTime() >= since) add(b.slotAt, 'diagnostics', b.labName, b.id, b.price, labs.get(b.labId)?.commissionPct ?? 15)
  }
  return rows.sort((a, b) => b.at.localeCompare(a.at))
}

/** GET /v1/commissions/ledger */
export const listLedger = (params: ListParams) => respond(() => query(ledger(), params, { search: ['counterparty', 'ref'] }))

/** GET /v1/commissions/stats */
export const getCommissionStats = () =>
  respond(() => {
    const rows = ledger()
    const by = (s: CommissionLedgerRow['stream']) => rows.filter((r) => r.stream === s).reduce((n, r) => n + r.commission, 0)
    return { consultation: by('consultation'), pharmacy: by('pharmacy'), diagnostics: by('diagnostics'), total: rows.reduce((n, r) => n + r.commission, 0) }
  })
