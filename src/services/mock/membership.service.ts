import type { BenefitArea, ListParams, Plan, PlanConfig } from '@/types'
import { DAY, nowIso, nowMs } from '@/lib/clock'
import { ApiError, actorName, audit, byId, commit, db, query, respond } from './core'

/** GET /v1/membership/members */
export const listMembers = (params: ListParams) =>
  respond(() => query(db().members, params, {
    search: ['id', 'name', 'mobile', 'city', 'patientId'],
    filter: { autoRenew: (r, v) => String(r.autoRenew) === v },
  }))

/** GET /v1/membership/stats */
export const getMembershipStats = () =>
  respond(() => {
    const { members, plans } = db()
    const live = members.filter((m) => m.status === 'active' || m.status === 'expiring')
    const since = nowMs() - 30 * DAY
    return {
      active: live.length,
      expiring: members.filter((m) => m.status === 'expiring').length,
      autoRenewPct: live.length ? Math.round((live.filter((m) => m.autoRenew).length / live.length) * 100) : 0,
      newLast30: members.filter((m) => new Date(m.startedAt).getTime() >= since).length,
      revenue: members.reduce((s, m) => s + m.pricePaid, 0),
      savedTotal: members.reduce((s, m) => s + m.saved.consultations + m.saved.pharmacy + m.saved.diagnostics, 0),
      byPlan: plans.map((p) => ({ code: p.id, name: p.name, members: live.filter((m) => m.planId === p.id).length })),
    }
  })

/** POST /v1/membership/members/:id/extend */
export const extendMember = (id: string, months: number) =>
  respond(() => {
    const row = byId(db().members, id)
    const from = Math.max(new Date(row.renewsAt).getTime(), nowMs())
    row.renewsAt = new Date(from + months * 30 * DAY).toISOString()
    row.status = 'active'
    row.cancelReason = undefined
    commit('members')
    syncPatient(row.patientId, true)
    audit(`Extended subscription by ${months} months`, id)
    return row
  })

/** POST /v1/membership/members/:id/cancel */
export const cancelMember = (id: string, reason: string) =>
  respond(() => {
    const row = byId(db().members, id)
    row.status = 'cancelled'
    row.autoRenew = false
    row.cancelReason = reason
    commit('members')
    syncPatient(row.patientId, false)
    audit('Cancelled subscription', id)
    return row
  })

/** PATCH /v1/membership/members/:id */
export const setAutoRenew = (id: string, autoRenew: boolean) =>
  respond(() => {
    const row = byId(db().members, id)
    row.autoRenew = autoRenew
    commit('members')
    audit(`${autoRenew ? 'Enabled' : 'Disabled'} auto-renew`, id)
    return row
  })

function syncPatient(patientId: string, isMember: boolean) {
  const p = db().patients.find((x) => x.id === patientId)
  if (p) {
    p.isMember = isMember
    commit('patients')
  }
}

function logPlan(subject: string, detail: string) {
  const d = db()
  d.planHistory.unshift({ id: `KDC-PL-${d.planHistory.length + 1}-${Date.now()}`, at: nowIso(), by: actorName(), subject, detail })
  commit('planHistory')
  audit(`Edited plan config: ${detail}`, subject)
}

/** GET /v1/membership/plans */
export const getPlans = () =>
  respond(() => {
    const d = db()
    return {
      plans: d.plans.map((p) => ({ ...p })),
      config: JSON.parse(JSON.stringify(d.planConfig)) as PlanConfig,
      history: [...d.planHistory],
      membersByPlan: Object.fromEntries(d.plans.map((p) => [p.id, d.members.filter((m) => m.planId === p.id && (m.status === 'active' || m.status === 'expiring')).length])) as Record<string, number>,
    }
  })

export type PlanInput = Pick<Plan, 'name' | 'price' | 'months' | 'discount' | 'tag' | 'best' | 'active'>

const validateDiscount = (n: number, label: string) => {
  if (!Number.isFinite(n) || n < 0 || n > 60) throw new ApiError(`${label} must be between 0% and 60%.`, 422)
}

/** PATCH /v1/membership/plans/:id */
export const updatePlan = (id: string, input: PlanInput) =>
  respond(() => {
    const d = db()
    const row = byId(d.plans, id)
    if (input.price <= 0) throw new ApiError('Price must be above ₹0.', 422)
    validateDiscount(input.discount, 'Discount')
    const changes = (['price', 'discount', 'months', 'name'] as const).filter((k) => row[k] !== input[k]).map((k) => `${k} ${row[k]} → ${input[k]}`)
    if (input.best) d.plans.forEach((p) => (p.best = false))
    Object.assign(row, input)
    commit('plans')
    logPlan(row.name, changes.join(', ') || 'Plan details updated')
    return { ...row }
  })

/** PUT /v1/membership/plan-config */
export const updatePlanConfig = (config: PlanConfig) =>
  respond(() => {
    const d = db()
    const areas = Object.keys(config.discount) as BenefitArea[]
    for (const a of areas) validateDiscount(config.discount[a], a)
    validateDiscount(config.headlineDiscount, 'Headline discount')
    const before = d.planConfig
    const changes = areas.filter((a) => before.discount[a] !== config.discount[a]).map((a) => `${a} ${before.discount[a]}% → ${config.discount[a]}%`)
    if (before.headlineDiscount !== config.headlineDiscount) changes.push(`headline ${before.headlineDiscount}% → ${config.headlineDiscount}%`)
    d.planConfig = config
    commit('planConfig')
    logPlan('Category discounts', changes.join(', ') || 'No change')
    return config
  })

/** The rate a member on this plan pays in a category: the plan's own rate, capped by what operations set for that stream. */
export const effectiveRate = (plan: Pick<Plan, 'discount'>, config: PlanConfig, area: BenefitArea) => Math.min(plan.discount, config.discount[area])

