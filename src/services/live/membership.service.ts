import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { BenefitArea, ListParams, Member, Paged, Plan, PlanChange, PlanConfig } from '@/types'
import { effectiveRate, planCode, planRate, MAX_DISCOUNT } from '../mock/membership.service'
import type { PlanInput } from '../mock/membership.service'

export { effectiveRate, planCode, planRate, MAX_DISCOUNT }

/* ---------------------------------------------------------------- members */

interface MemberRow {
  id: string
  patientCode: string
  name: string | null
  mobile: string | null
  city: string | null
  plan: { code: string; name: string }
  discountPct: number
  pricePaid: number
  startedAt: string | null
  renewsAt: string | null
  status: Member['status']
  autoRenew: boolean
  cancelReason: string | null
  saved: Record<BenefitArea, number>
}

const toMember = (m: MemberRow): Member => ({
  id: m.id,
  patientId: m.patientCode,
  name: m.name ?? 'Deleted patient',
  mobile: m.mobile ?? '',
  city: m.city ?? '',
  planId: m.plan.code,
  planName: m.plan.name,
  pricePaid: m.pricePaid,
  discount: m.discountPct,
  startedAt: m.startedAt ?? '',
  renewsAt: m.renewsAt ?? '',
  status: m.status,
  autoRenew: m.autoRenew,
  saved: m.saved,
  cancelReason: m.cancelReason ?? undefined,
})

/** GET /admin/members */
export function listMembers(params: ListParams): Promise<Paged<Member>> {
  return pagedList(params, async (p) =>
    mapPage(
      await api.get<Paged<MemberRow>>(
        '/admin/members',
        listQuery(p, {
          sort: { pricePaid: 'total', discount: 'discountPct' },
          filters: { planId: 'plan', autoRenew: (v) => ({ autoRenew: v === 'true' ? 'yes' : 'no' }) },
        }),
      ),
      toMember,
    ),
  )
}

interface PlanRow {
  code: string
  name: string
  price: number
  months: number
  discountPct: number
  pharmacyPct: number | null
  diagnosticsPct: number | null
  tag: string | null
  isBest: boolean
  active: boolean
}

const toPlan = (p: PlanRow): Plan => ({ id: p.code, name: p.name, price: p.price, months: p.months, discount: p.discountPct, pharmacyDiscount: p.pharmacyPct ?? undefined, diagnosticsDiscount: p.diagnosticsPct ?? undefined, tag: p.tag ?? undefined, best: p.isBest, active: p.active })

/** GET /admin/members/stats, with the plan names for the per-plan chart. */
export async function getMembershipStats() {
  const [s, plans] = await Promise.all([
    api.get<{ active: number; expiring: number; autoRenewPct: number; newLast30: number; revenue: number; savedTotal: number; byPlan: Record<string, number> }>('/admin/members/stats'),
    api.get<PlanRow[]>('/admin/membership/plans'),
  ])
  return { ...s, byPlan: plans.map((p) => ({ code: p.code, name: p.name, members: s.byPlan[p.code] ?? 0 })) }
}

/** POST /admin/members: a free plan for a patient (their account id). */
export async function grantMember(patientId: string, planId: string, reason: string): Promise<void> {
  await api.post('/admin/members', { patientUserId: Number(patientId), planCode: planId, reason })
}

/** POST /admin/members/:code/extend. Only a running membership can be extended (the demo also revived cancelled ones). */
export async function extendMember(id: string, months: number): Promise<Member> {
  await api.post(`/admin/members/${encodeURIComponent(id)}/extend`, { months: Number(months) })
  return memberRow(id)
}

/** POST /admin/members/:code/cancel: member pricing stops immediately; nothing is refunded. */
export async function cancelMember(id: string, reason: string): Promise<Member> {
  await api.post(`/admin/members/${encodeURIComponent(id)}/cancel`, { reason: reason?.trim() || 'Cancelled by KDC+' })
  return memberRow(id)
}

/** PATCH /admin/members/:code {autoRenew}. Auto-renew is recorded; renewal billing isn't built yet. */
export async function setAutoRenew(id: string, autoRenew: boolean): Promise<Member> {
  await api.patch(`/admin/members/${encodeURIComponent(id)}`, { autoRenew })
  return memberRow(id)
}

/** The member's list row (the detail endpoint has the patient's view, not the admin row). */
async function memberRow(code: string): Promise<Member> {
  const page = await api.get<Paged<MemberRow>>('/admin/members', { q: code, limit: 5 })
  const row = page.rows.find((r) => r.id === code)
  if (!row) throw new ApiError('Subscription not found.', 404)
  return toMember(row)
}

/* ---------------------------------------------------------------- plans */

/**
 * The patient app's "save up to X%" banner. The server doesn't store it: it is
 * the highest category cap, shown read-only. Changing it here is refused rather
 * than silently dropped.
 */
let headline = 0
const headlineOf = (caps: Record<BenefitArea, number>) => Math.max(0, ...Object.values(caps))

/** A changed value as people read it: an empty tag is "none", not "null". */
const shown = (v: unknown): string => (v === null || v === undefined || v === '' ? 'none' : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v))

// A deleted plan is stored as the page shows it: these only repeat its price and discounts.
const DERIVED = new Set(['code', 'discounts', 'perMonth', 'gstPct', 'gst', 'totalWithGst'])

const changeText = (changes: unknown): string => {
  if (!changes || typeof changes !== 'object') return 'Updated'
  const parts = Object.entries(changes as Record<string, unknown>).filter(([k]) => !DERIVED.has(k)).map(([k, v]) => {
    const label = k === 'discountPct' ? 'consultation discount' : k === 'pharmacyPct' ? 'pharmacy discount' : k === 'diagnosticsPct' ? 'lab tests discount' : k === 'isBest' ? 'best value' : k
    if (v && typeof v === 'object' && 'from' in v && 'to' in v) return `${label} ${shown((v as { from: unknown }).from)} → ${shown((v as { to: unknown }).to)}`
    return `${label} ${shown(v)}`
  })
  return parts.join(', ') || 'Updated'
}

/** GET /admin/membership/plans, /config, /history and the member counts per plan. */
export async function getPlans(): Promise<{ plans: Plan[]; config: PlanConfig; history: PlanChange[]; membersByPlan: Record<string, number> }> {
  const [plans, caps, history, stats] = await Promise.all([
    api.get<PlanRow[]>('/admin/membership/plans'),
    api.get<Record<BenefitArea, number>>('/admin/membership/config'),
    api.get<{ at: string; by: string | null; subject: string; changes: unknown }[]>('/admin/membership/history'),
    api.get<{ byPlan: Record<string, number> }>('/admin/members/stats'),
  ])
  headline = headlineOf(caps)
  return {
    plans: plans.map(toPlan),
    config: { discount: { consultations: caps.consultations ?? 0, pharmacy: caps.pharmacy ?? 0, diagnostics: caps.diagnostics ?? 0 }, headlineDiscount: headline },
    history: history.map((h, i) => ({ id: `${h.at}-${i}`, at: h.at, by: h.by ?? 'System', subject: h.subject, detail: changeText(h.changes) })),
    membersByPlan: stats.byPlan,
  }
}

/** PATCH /admin/membership/plans/:code. Running memberships keep the discount they were bought with. */
export async function updatePlan(id: string, input: PlanInput): Promise<Plan> {
  const body = {
    name: input.name,
    price: Number(input.price),
    months: Number(input.months),
    discountPct: Number(input.discount),
    pharmacyPct: input.pharmacyDiscount === undefined ? null : Number(input.pharmacyDiscount),
    diagnosticsPct: input.diagnosticsDiscount === undefined ? null : Number(input.diagnosticsDiscount),
    tag: input.tag ?? '',
    isBest: Boolean(input.best),
    active: Boolean(input.active),
  }
  return toPlan(await api.patch<PlanRow>(`/admin/membership/plans/${encodeURIComponent(id)}`, body))
}

/** DELETE /admin/membership/plans/:code: only a plan nobody ever bought (409 otherwise: take it off sale instead). */
export async function deletePlan(id: string): Promise<void> {
  await api.del(`/admin/membership/plans/${encodeURIComponent(id)}`)
}

/**
 * POST /admin/membership/plans. The code (used in links and records) comes from the name; if another
 * plan already has it, a short suffix is added once.
 */
export async function createPlan(input: PlanInput): Promise<Plan> {
  const body = {
    name: input.name,
    price: Number(input.price),
    months: Number(input.months),
    discountPct: Number(input.discount),
    pharmacyPct: input.pharmacyDiscount === undefined ? null : Number(input.pharmacyDiscount),
    diagnosticsPct: input.diagnosticsDiscount === undefined ? null : Number(input.diagnosticsDiscount),
    tag: input.tag ?? '',
    isBest: Boolean(input.best),
    active: Boolean(input.active),
  }
  const code = planCode(input.name)
  try {
    return toPlan(await api.post<PlanRow>('/admin/membership/plans', { ...body, code }))
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 409) throw e
    return toPlan(await api.post<PlanRow>('/admin/membership/plans', { ...body, code: `${code}-${Date.now().toString(36).slice(-4)}` }))
  }
}

/** PUT /admin/membership/config: the cap per category (the member rate is min(plan discount, cap)). */
export async function updatePlanConfig(config: PlanConfig): Promise<PlanConfig> {
  // The headline is derived (the highest category cap): only the caps are saved.
  const caps = await api.put<Record<BenefitArea, number>>('/admin/membership/config', config.discount)
  headline = headlineOf(caps)
  return { discount: { consultations: caps.consultations, pharmacy: caps.pharmacy, diagnostics: caps.diagnostics }, headlineDiscount: headline }
}
