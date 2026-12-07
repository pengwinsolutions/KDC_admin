import type { Consultation, ListParams, PrescriptionDetail } from '@/types'
import { ApiError } from '@/lib/api/errors'
import { audit, byId, commit, db, query, respond } from './core'

const LIVE: Consultation['state'][] = ['live', 'waiting']
const config = {
  search: ['id', 'appointmentId', 'patientName', 'doctorName', 'specialty'] as (keyof Consultation & string)[],
  filter: { flagged: (r: Consultation, v: string) => (v === 'yes') === r.flagged },
}

/** GET /v1/consultations/live */
export const listLiveConsultations = (params: ListParams) =>
  respond(() => query(db().consultations.filter((c) => LIVE.includes(c.state)), params, config))

/** GET /v1/consultations */
export const listConsultationHistory = (params: ListParams) =>
  respond(() => query(db().consultations.filter((c) => !LIVE.includes(c.state)), params, config))

/** GET /v1/consultations/stats */
export const getConsultationStats = () =>
  respond(() => {
    const all = db().consultations
    const live = all.filter((c) => c.state === 'live')
    const waiting = all.filter((c) => c.state === 'waiting')
    const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : 0)
    const latencies = live.flatMap((c) => (c.latencyMs === null ? [] : [c.latencyMs]))
    return {
      live: live.length,
      waiting: waiting.length,
      avgWait: avg(all.map((c) => c.waitMin)),
      poor: all.filter((c) => LIVE.includes(c.state) && c.quality === 'poor').length,
      flagged: all.filter((c) => c.flagged).length,
      avgLatency: latencies.length ? avg(latencies) : (null as number | null),
    }
  })

/** Mock of the realtime feed: nudges elapsed minutes and network metrics on live calls. */
export const tickLiveConsultations = () =>
  respond(() => {
    for (const c of db().consultations) {
      if (c.state === 'live' && c.latencyMs !== null) {
        c.latencyMs = Math.max(30, c.latencyMs + (c.id.charCodeAt(c.id.length - 1) % 2 ? 9 : -7))
      }
    }
    return true
  }, 40)

/** POST /v1/consultations/:id/flag */
export const flagConsultation = (id: string, reason: string) =>
  respond(() => {
    const row = byId(db().consultations, id)
    row.flagged = true
    row.flagReason = reason
    commit('consultations')
    audit('Flagged consultation', id)
    return row
  })

/** DELETE /v1/consultations/:id/flag */
export const clearFlag = (id: string) =>
  respond(() => {
    const row = byId(db().consultations, id)
    row.flagged = false
    row.flagReason = undefined
    commit('consultations')
    audit('Cleared consultation flag', id)
    return row
  })

/** POST /v1/consultations/:id/end */
export const endConsultation = (id: string, reason: string) =>
  respond(() => {
    const d = db()
    const row = byId(d.consultations, id)
    row.state = 'dropped'
    row.flagged = true
    row.flagReason = reason
    const appt = d.appointments.find((a) => a.id === row.appointmentId)
    if (appt) appt.status = 'completed'
    commit('consultations', 'appointments')
    audit('Ended consultation', id)
    return row
  })

/** GET /admin/prescriptions/:code: the demo has no prescription bodies. */
export const getPrescription = (code: string): Promise<PrescriptionDetail> =>
  respond((): PrescriptionDetail => {
    throw new ApiError(`Prescription ${code} isn't available in the demo.`, 404)
  })
