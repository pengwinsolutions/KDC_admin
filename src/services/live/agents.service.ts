import { api, saveBlob } from '@/lib/api/http'
import { listQuery, mapPage, pagedList, type ListMapping } from '@/lib/api/list'
import type { ListParams, Paged } from '@/types'
import { servicesOf, type AgentDelivery, type DeliveryOutcome } from '../agents.types'
import type { ServiceArea } from '../agents.types'
import type { AgentLogin, AgentBulkResult, AgentContact, AgentInput, AgentJob, AgentJobOutcome, AgentNote, AgentStats, AgentTimelineEntry, AgentWeek, CashEntry, CashSummary, FieldAgentDetail, FieldAgentRow } from '../agents.types'

/**
 * Labs → Field agents against /admin/agents (diagnostics module) and POST /admin/agents
 * (accounts). Rows come with the mobile masked; revealAgentContact shows it (audited).
 * Every filter and sort is on the server.
 */

const enc = encodeURIComponent

type Row = Omit<FieldAgentRow, 'status' | 'agentStatus'> & { status: 'active' | 'inactive'; displayStatus: FieldAgentRow['status'] }
type Detail = Omit<FieldAgentDetail, 'status' | 'agentStatus'> & { status: 'active' | 'inactive'; displayStatus: FieldAgentRow['status'] }

const NO_DELIVERIES = { active: 0, delivered30d: 0, failed30d: 0, failedPct30d: null }
const toRow = <T extends Row>(r: T) => ({ ...r, status: r.displayStatus, agentStatus: r.status, services: servicesOf(r.services), deliveries: r.deliveries ?? NO_DELIVERIES })
const toDetail = (d: Detail): FieldAgentDetail => ({ ...toRow(d), profile: { ...d.profile, services: servicesOf(d.profile?.services ?? d.services) }, activeDeliveries: d.activeDeliveries ?? [] })

/** Panel keys are the server's; filters pass through as they are. */
const MAPPING: ListMapping = {}

export const listAgents = (params: ListParams): Promise<Paged<FieldAgentRow>> =>
  pagedList(params, async (p) => mapPage(await api.get<Paged<Row>>('/admin/agents/roster', listQuery(p, MAPPING)), toRow))

export const getAgentStats = () => api.get<AgentStats>('/admin/agents/roster/stats')

/** POST /admin/agents/:code/login: a temporary agent-app password (empty: generated), shown once; signs them out everywhere. */
export const changeAgentMobile = (code: string, mobile: string, reason: string): Promise<{ code: string; mobile: string }> => api.post(`/admin/agents/${enc(code)}/mobile`, { mobile, reason })
export const setAgentPassword = (code: string, password?: string): Promise<AgentLogin> => api.post<AgentLogin>(`/admin/agents/${enc(code)}/login`, password ? { password } : {})

export async function revealAgentContact(code: string): Promise<AgentContact> {
  const r = await api.post<{ mobile: string | null; email: string | null; emergencyPhone: string | null }>(`/admin/agents/${enc(code)}/reveal-contact`)
  return { mobile: r.mobile ?? '', email: r.email, emergencyPhone: r.emergencyPhone }
}

/** GET /admin/agents/roster/export: the server's CSV (audited, agents.approve). */
export async function exportAgents(params: ListParams): Promise<{ rows: number; name: string }> {
  const query = listQuery({ ...params, page: 1, pageSize: 1 }, MAPPING)
  delete query.page
  delete query.limit
  const { blob, name } = await api.file('/admin/agents/roster/export', query)
  const rows = Math.max(0, (await blob.text()).split('\r\n').filter(Boolean).length - 1)
  const file = name ?? 'kdc-field-agents.csv'
  saveBlob(blob, file)
  return { rows, name: file }
}

export const bulkAgents = (codes: string[], action: 'activate' | 'deactivate' | 'set_capacity', opts: { reason?: string; value?: number } = {}) =>
  api.post<AgentBulkResult>('/admin/agents/bulk', { codes, action, ...(opts.reason ? { reason: opts.reason } : {}), ...(opts.value !== undefined ? { value: opts.value } : {}) })

/** GET /admin/agents/service-areas: PIN codes in a city (area names, last 30 days' collections, agents covering), searchable. */
export const listServiceAreas = (city: string, q = ''): Promise<ServiceArea[]> => api.get<ServiceArea[]>('/admin/agents/service-areas', { city, ...(q.trim() ? { q: q.trim() } : {}) })

export const getFieldAgent = async (code: string): Promise<FieldAgentDetail> => toDetail(await api.get<Detail>(`/admin/agents/${enc(code)}`))

const nul = (s: string | undefined) => (s === undefined ? undefined : s.trim() || null)
function profileBody(v: Partial<AgentInput>) {
  const body: Record<string, unknown> = {
    name: v.name,
    city: v.city,
    capacityPerDay: v.capacityPerDay,
    vehicleType: v.vehicleType === undefined ? undefined : v.vehicleType || null,
    vehicleNumber: nul(v.vehicleNumber),
    idProofType: v.idProofType === undefined ? undefined : v.idProofType || null,
    idProofLast4: nul(v.idProofLast4),
    emergencyName: nul(v.emergencyName),
    emergencyRelation: nul(v.emergencyRelation),
    emergencyPhone: v.emergencyPhone === null ? null : v.emergencyPhone || undefined,
    joinedOn: nul(v.joinedOn),
    homePincode: nul(v.homePincode),
    servicePincodes: v.servicePincodes,
    services: v.services,
  }
  return Object.fromEntries(Object.entries(body).filter(([, x]) => x !== undefined))
}

export const updateFieldAgent = async (code: string, v: Partial<AgentInput>) => toDetail(await api.patch<Detail>(`/admin/agents/${enc(code)}`, profileBody(v)))

/** POST /admin/agents: the account and the profile in one go. */
export async function registerFieldAgent(v: AgentInput): Promise<{ code: string }> {
  const body = profileBody(v)
  // On register an empty value is simply left out.
  for (const k of Object.keys(body)) if (body[k] === null) delete body[k]
  const r = await api.post<{ agentCode: string }>('/admin/agents', { ...body, mobile: v.mobile, ...(v.email ? { email: v.email } : {}), ...(v.password ? { password: v.password } : {}) })
  return { code: r.agentCode }
}

export const setAgentStatus = async (code: string, status: 'active' | 'inactive', reason?: string) => toDetail(await api.patch<Detail>(`/admin/agents/${enc(code)}`, { status, ...(reason ? { reason } : {}) }))

export const listAgentJobs = (code: string, page: number, outcome?: AgentJobOutcome | '') => api.get<Paged<AgentJob>>(`/admin/agents/${enc(code)}/jobs`, { page, limit: 20, ...(outcome ? { outcome } : {}) })

/** GET /admin/agents/:code/deliveries: medicine deliveries they rode, newest first. */
export const listAgentDeliveries = (code: string, page: number, outcome?: DeliveryOutcome | ''): Promise<Paged<AgentDelivery>> =>
  api.get<Paged<AgentDelivery>>(`/admin/agents/${enc(code)}/deliveries`, { page, limit: 20, ...(outcome ? { outcome } : {}) })

export const getAgentPerformance = (code: string) => api.get<{ weeks: AgentWeek[] }>(`/admin/agents/${enc(code)}/performance`).then((r) => r.weeks)

type Ledger = Paged<Omit<CashEntry, 'by'> & { by: { id: number; name: string | null } | null }> & { summary: CashSummary }
const toLedger = (r: Ledger) => ({ ...mapPage(r, (e) => ({ ...e, orderCode: e.orderCode ?? null, by: e.by?.name ?? null })), summary: r.summary })

export const getAgentCash = async (code: string, page: number) => toLedger(await api.get<Ledger>(`/admin/agents/${enc(code)}/cash`, { page, limit: 25 }))
export const depositAgentCash = async (code: string, body: { amount: number; reference: string; note?: string }) => toLedger(await api.post<Ledger>(`/admin/agents/${enc(code)}/cash/deposit`, body))
export const adjustAgentCash = async (code: string, body: { amount: number; note: string }) => toLedger(await api.post<Ledger>(`/admin/agents/${enc(code)}/cash/adjust`, body))

export async function getAgentTimeline(code: string, page: number): Promise<Paged<AgentTimelineEntry>> {
  return api.get<Paged<AgentTimelineEntry>>(`/admin/agents/${enc(code)}/timeline`, { page, limit: 25 })
}

type NoteRow = { id: number; body: string; pinned: boolean; author: { id: number; name: string | null } | null; createdAt: string }
const toNote = (n: NoteRow): AgentNote => ({ id: String(n.id), body: n.body, pinned: n.pinned, author: n.author?.name ?? null, createdAt: n.createdAt })

export const listAgentNotes = async (code: string) => (await api.get<Paged<NoteRow>>(`/admin/agents/${enc(code)}/notes`, { limit: 100 })).rows.map(toNote)
export const addAgentNote = async (code: string, body: string, pinned: boolean) => toNote(await api.post<NoteRow>(`/admin/agents/${enc(code)}/notes`, { body, pinned }))
export const setAgentNotePinned = async (code: string, id: string, pinned: boolean) => toNote(await api.patch<NoteRow>(`/admin/agents/${enc(code)}/notes/${enc(id)}`, { pinned }))
