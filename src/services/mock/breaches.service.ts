import type { Breach, BreachAudience, BreachInput, ListParams } from '@/types'
import { nowIso } from '@/lib/clock'
import { listAgents } from './agents.service'
import { ApiError, audit, byId, commit, db, nextId, query, respond } from './core'

const hoursAfter = (iso: string, h: number) => new Date(Date.parse(iso) + h * 3_600_000).toISOString()

/** GET /v1/admin/breaches */
export const listBreaches = (params: ListParams) =>
  respond(() => query(db().breaches, { ...params, sort: { key: 'discoveredAt', dir: 'desc' } }, { search: [] }))

export const getBreach = (id: string) => respond(() => ({ ...byId(db().breaches, id) }))

function write(row: Breach, input: BreachInput, action: string) {
  Object.assign(row, input, { updatedAt: nowIso() })
  row.deadlines = { certIn: hoursAfter(row.discoveredAt, 6), boardReport: hoursAfter(row.discoveredAt, 72) }
  commit('breaches')
  audit(action, row.id)
  return { ...row }
}

export const createBreach = (input: BreachInput) =>
  respond(() => {
    const row = {
      id: nextId('KDC-DB-', db().breaches), occurredAt: null, location: null, affectedCount: null, likelyImpact: null, mitigation: null, safetySteps: null, cause: null, remedialMeasures: null,
      status: 'open', certInReportedAt: null, boardIntimatedAt: null, boardReportedAt: null, peopleNotifiedAt: null, peopleNotified: 0, createdAt: nowIso(),
    } as unknown as Breach
    db().breaches.unshift(row)
    return write(row, input, 'Recorded data breach')
  })

export const updateBreach = (id: string, input: BreachInput) =>
  respond(() => {
    const row = byId(db().breaches, id)
    const next = { ...row, ...input }
    if (next.status === 'closed' && !(next.certInReportedAt && next.boardIntimatedAt && next.boardReportedAt)) throw new ApiError('Record the CERT-In report, the Board intimation and the detailed Board report before closing.', 409)
    return write(row, input, 'Updated data breach')
  })

export const notifyBreach = async (id: string, audience: BreachAudience, patientCodes?: string[]) => {
  const agents = audience === 'agents' ? (await listAgents({ page: 1, pageSize: 1 })).total : 0
  return respond(() => {
    const row = byId(db().breaches, id)
    const told = audience === 'agents' ? agents : audience === 'doctors' ? db().doctors.length : audience === 'all' ? db().patients.length : db().patients.filter((p) => patientCodes?.includes(p.id)).length
    row.peopleNotifiedAt = nowIso()
    // shortcut: the demo keeps no list of who was told, so repeats count the larger audience; the server counts people.
    row.peopleNotified = Math.max(row.peopleNotified, told)
    return write(row, {}, 'Notified people of data breach')
  })
}
