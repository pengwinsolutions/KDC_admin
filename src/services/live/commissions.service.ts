import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { CommissionLedgerRow, CommissionRule, ListParams, Paged } from '@/types'
import type * as mock from '../mock/commissions.service'

export type RuleInput = Omit<CommissionRule, 'id' | 'isDefault'>

interface RuleRow {
  id: string
  name: string
  stream: CommissionRule['stream']
  scope: string
  scopeType: 'default' | 'specialty' | 'doctor' | 'partner'
  target: string | null
  percent: number
  effectiveFrom: string | null
  status: CommissionRule['status']
  isDefault: boolean
}

const toRule = (r: RuleRow): CommissionRule => ({ id: r.id, name: r.name, stream: r.stream, scope: r.scope, percent: r.percent, effectiveFrom: r.effectiveFrom ?? '', status: r.status, isDefault: r.isDefault })

/** GET /admin/commission-rules: the three stream defaults (Settings values) and the rules. Not sortable on the server. */
export function listRules(params: ListParams): Promise<Paged<CommissionRule>> {
  return pagedList(params, async (p) => mapPage(await api.get<Paged<RuleRow>>('/admin/commission-rules', listQuery({ ...p, sort: undefined })), toRule))
}

/**
 * The panel's "Applies to" is text like "Specialty: Cardiologist", "Doctor: KDC-DR-…"
 * or "Partner: KDC-PH-…". The server wants the kind and a specialty slug, doctor
 * code or partner code.
 */
async function target(stream: RuleInput['stream'], text: string): Promise<{ scope: 'specialty' | 'doctor' | 'partner'; target: string }> {
  const m = /^\s*(specialty|doctor|partner)\s*:\s*(.+?)\s*$/i.exec(text)
  if (!m) {
    throw new ApiError(stream === 'consultation' ? 'Write “Applies to” as “Specialty: Cardiologist” or “Doctor: <doctor ID>”.' : 'Write “Applies to” as “Partner: <pharmacy or lab ID>”.', 422, { scope: ['Start with Specialty:, Doctor: or Partner:'] })
  }
  const scope = m[1].toLowerCase() as 'specialty' | 'doctor' | 'partner'
  const value = m[2]
  if (scope !== 'specialty') return { scope, target: value.toUpperCase() }
  const all = await api.get<{ name: string; slug: string; practitionerTitle: string | null }[]>('/public/specialties')
  const v = value.toLowerCase()
  const hit = all.find((s) => s.slug === v || s.name.toLowerCase() === v || s.practitionerTitle?.toLowerCase() === v)
  if (!hit) throw new ApiError(`No specialty matches “${value}”.`, 422, { scope: [`No specialty matches “${value}”`] })
  return { scope, target: hit.slug }
}

/** The server derives "scheduled" from a future start date; it stores active or paused. */
const storedStatus = (s: RuleInput['status']) => (s === 'paused' ? 'paused' : 'active')

/** POST /admin/commission-rules. */
export async function createRule(input: RuleInput): Promise<CommissionRule> {
  const where = await target(input.stream, input.scope)
  return toRule(await api.post<RuleRow>('/admin/commission-rules', { name: input.name, stream: input.stream, ...where, percent: Number(input.percent), effectiveFrom: input.effectiveFrom, status: storedStatus(input.status) }))
}

/**
 * PATCH /admin/commission-rules/:id. A default rule only takes a new percent (it
 * is the Settings value). "Applies to" is resolved again only when it changed,
 * against the rule as saved (GET /admin/commission-rules/:id).
 */
export async function updateRule(id: string, input: Partial<RuleInput>): Promise<CommissionRule> {
  const path = `/admin/commission-rules/${encodeURIComponent(id)}`
  if (id.startsWith('default-')) {
    if (input.percent === undefined || Object.keys(input).some((k) => k !== 'percent')) throw new ApiError('A default rule only takes a new percent: it always applies.', 409)
    return toRule(await api.patch<RuleRow>(path, { percent: Number(input.percent) }))
  }
  const current = await api.get<RuleRow>(path)
  const body: Record<string, unknown> = {}
  if (input.name !== undefined) body.name = input.name
  if (input.percent !== undefined) body.percent = Number(input.percent)
  if (input.effectiveFrom !== undefined) body.effectiveFrom = input.effectiveFrom
  if (input.status !== undefined) body.status = storedStatus(input.status)
  const stream = input.stream ?? current.stream
  if (input.stream !== undefined) body.stream = input.stream
  if (input.scope !== undefined && input.scope !== current.scope) Object.assign(body, await target(stream ?? 'consultation', input.scope))
  else if (input.stream !== undefined && input.stream !== current.stream && current.target && current.scopeType !== 'default') Object.assign(body, { scope: current.scopeType, target: current.target })
  return toRule(await api.patch<RuleRow>(path, body))
}

/** DELETE /admin/commission-rules/:id (defaults can't be deleted: 409). */
export async function deleteRule(id: string): Promise<boolean> {
  await api.del(`/admin/commission-rules/${encodeURIComponent(id)}`)
  return true
}

/** GET /admin/commissions/ledger (last 60 days, newest first; not sortable on the server). */
export function listLedger(params: ListParams): Promise<Paged<CommissionLedgerRow>> {
  return pagedList(params, async (p) => mapPage(await api.get<Paged<CommissionLedgerRow>>('/admin/commissions/ledger', listQuery({ ...p, sort: undefined })), (r) => r))
}

/** GET /admin/commissions/stats (last 60 days). */
export async function getCommissionStats(): ReturnType<typeof mock.getCommissionStats> {
  const s = await api.get<{ consultation: number; pharmacy: number; diagnostics: number; total: number }>('/admin/commissions/stats')
  return { consultation: s.consultation, pharmacy: s.pharmacy, diagnostics: s.diagnostics, total: s.total }
}
