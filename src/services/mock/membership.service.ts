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

/** POST /v1/membership/members */
export const grantMember = (patientId: string, planId: string, reason: string): Promise<void> =>
  respond(() => {
    const { members, plans, patients } = db()
    const patient = byId(patients, patientId)
    const plan = byId(plans, planId)
    if (members.some((m) => m.patientId === patientId && (m.status === 'active' || m.status === 'expiring'))) throw new ApiError('This patient already has KDC+ Plus. Extend their subscription instead.', 409)
    const id = `KDC-MB-${Date.now()}`
    members.unshift({ id, patientId, name: patient.name, mobile: patient.mobile, city: patient.city, planId, planName: plan.name, pricePaid: 0, discount: plan.discount, startedAt: nowIso(), renewsAt: new Date(nowMs() + plan.months * 30 * DAY).toISOString(), status: 'active', autoRenew: true, saved: { consultations: 0, pharmacy: 0, diagnostics: 0 } })
    commit('members')
    syncPatient(patientId, true)
    audit(`Gave a subscription: ${reason}`, id)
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

export type PlanInput = Pick<Plan, 'name' | 'price' | 'months' | 'discount' | 'pharmacyDiscount' | 'diagnosticsDiscount' | 'tag' | 'best' | 'active'>

/** Discounts run 0–100%: 100% makes that category free for subscribers. */
export const MAX_DISCOUNT = 100

const validateDiscount = (n: number, label: string) => {
  if (!Number.isFinite(n) || n < 0 || n > MAX_DISCOUNT) throw new ApiError(`${label} must be between 0% and ${MAX_DISCOUNT}%.`, 422)
}

/** PATCH /v1/membership/plans/:id */
export const updatePlan = (id: string, input: PlanInput) =>
  respond(() => {
    const d = db()
    const row = byId(d.plans, id)
    if (input.price <= 0) throw new ApiError('Price must be above ₹0.', 422)
    validateDiscount(input.discount, 'Discount')
    if (input.pharmacyDiscount !== undefined) validateDiscount(input.pharmacyDiscount, 'Pharmacy discount')
    if (input.diagnosticsDiscount !== undefined) validateDiscount(input.diagnosticsDiscount, 'Lab tests discount')
    const changes = (['price', 'discount', 'pharmacyDiscount', 'diagnosticsDiscount', 'months', 'name'] as const).filter((k) => row[k] !== input[k]).map((k) => `${k} ${row[k]} → ${input[k]}`)
    if (input.best) d.plans.forEach((p) => (p.best = false))
    Object.assign(row, input)
    commit('plans')
    logPlan(row.name, changes.join(', ') || 'Plan details updated')
    return { ...row }
  })

/** DELETE /v1/membership/plans/:id: only a plan nobody ever subscribed to. */
export const deletePlan = (id: string) =>
  respond(() => {
    const d = db()
    const row = byId(d.plans, id)
    const n = d.members.filter((m) => m.planId === id).length
    if (n) throw new ApiError(`${n} ${n === 1 ? 'subscription uses' : 'subscriptions use'} this plan, so it can't be deleted. Switch off "On sale in the app" to stop new purchases.`, 409)
    d.plans = d.plans.filter((p) => p.id !== id)
    commit('plans')
    logPlan(row.name, 'Plan deleted')
  })

/** A plan's code from its name ("6 months plus" → "6-months-plus"), as the server accepts it. */
export const planCode = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24).replace(/-+$/, '') || 'plan'

/** POST /v1/membership/plans */
export const createPlan = (input: PlanInput) =>
  respond(() => {
    const d = db()
    if (input.price <= 0) throw new ApiError('Price must be above ₹0.', 422)
    validateDiscount(input.discount, 'Discount')
    if (input.pharmacyDiscount !== undefined) validateDiscount(input.pharmacyDiscount, 'Pharmacy discount')
    if (input.diagnosticsDiscount !== undefined) validateDiscount(input.diagnosticsDiscount, 'Lab tests discount')
    let id = planCode(input.name)
    if (d.plans.some((p) => p.id === id)) id = `${id}-${nowMs().toString(36).slice(-4)}`
    if (input.best) d.plans.forEach((p) => (p.best = false))
    const row: Plan = { ...input, id }
    d.plans.push(row)
    commit('plans')
    logPlan(row.name, `Plan created: ₹${row.price} for ${row.months} months, ${row.discount}% off`)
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
export const planRate = (plan: Pick<Plan, 'discount' | 'pharmacyDiscount' | 'diagnosticsDiscount'>, area: BenefitArea) =>
  area === 'pharmacy' ? (plan.pharmacyDiscount ?? plan.discount) : area === 'diagnostics' ? (plan.diagnosticsDiscount ?? plan.discount) : plan.discount

export const effectiveRate = (plan: Pick<Plan, 'discount' | 'pharmacyDiscount' | 'diagnosticsDiscount'>, config: PlanConfig, area: BenefitArea) => Math.min(planRate(plan, area), config.discount[area])

