import { api } from '@/lib/api/http'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { CallQuality, Consultation, ListParams, Paged, PrescriptionDetail } from '@/types'

/** The backend's admin consultation row. Network figures are null until the video provider reports them. */
interface ApiConsultation {
  id: string
  appointmentId: string
  patientName: string
  doctorName: string
  specialty: string | null
  mode: 'video' | 'audio' | 'clinic'
  state: Consultation['state']
  startedAt: string | null
  elapsedMin: number | null
  waitMin: number | null
  packetLossPct: number | null
  latencyMs: number | null
  reconnects: number | null
  quality: CallQuality | null
  prescriptionSent: boolean
  rxId: string | null
  flagged: boolean
  flagReason: string | null
}

const toRow = (c: ApiConsultation): Consultation => ({
  id: c.id,
  appointmentId: c.appointmentId,
  patientName: c.patientName,
  doctorName: c.doctorName,
  specialty: c.specialty ?? '',
  mode: c.mode,
  startedAt: c.startedAt ?? '',
  elapsedMin: c.elapsedMin ?? 0,
  waitMin: c.waitMin ?? 0,
  state: c.state,
  // No measurement yet (no video provider connected): the badge shows "unknown", not a made-up grade.
  quality: (c.quality ?? 'unknown') as CallQuality,
  // Null stays null: the panel shows "Not measured", not a perfect 0.
  packetLossPct: c.packetLossPct,
  latencyMs: c.latencyMs,
  reconnects: c.reconnects,
  prescriptionSent: c.prescriptionSent,
  rxId: c.rxId ?? undefined,
  flagged: c.flagged,
  flagReason: c.flagReason ?? undefined,
})

/**
 * GET /admin/consultations/live returns every waiting, live and dropped session at
 * once (no paging or filters), so search, filters, sort and paging happen here.
 */
export async function listLiveConsultations(params: ListParams): Promise<Paged<Consultation>> {
  let rows = (await api.get<ApiConsultation[]>('/admin/consultations/live')).map(toRow)
  const q = params.q?.trim().toLowerCase()
  if (q) rows = rows.filter((r) => [r.id, r.appointmentId, r.patientName, r.doctorName, r.specialty].some((v) => v.toLowerCase().includes(q)))
  for (const [key, value] of Object.entries(params.filters ?? {})) {
    if (!value) continue
    rows = rows.filter((r) => (key === 'flagged' ? (value === 'yes') === r.flagged : String((r as unknown as Record<string, unknown>)[key]) === value))
  }
  if (params.sort) {
    const { key, dir } = params.sort
    const f = dir === 'asc' ? 1 : -1
    rows = [...rows].sort((a, b) => {
      const x = (a as unknown as Record<string, unknown>)[key]
      const y = (b as unknown as Record<string, unknown>)[key]
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), 'en-IN', { numeric: true })) * f
    })
  }
  const start = (params.page - 1) * params.pageSize
  return { rows: rows.slice(start, start + params.pageSize), total: rows.length, page: params.page, pageSize: params.pageSize }
}

/** GET /admin/consultations: every session, newest first (the server's history also lists ones still running). */
export const listConsultationHistory = (params: ListParams): Promise<Paged<Consultation>> =>
  pagedList(params, async (p) =>
    mapPage(await api.get<Paged<ApiConsultation>>('/admin/consultations', listQuery(p, { sort: { startedAt: 'startedAt', id: 'createdAt', doctorName: null, patientName: null, waitMin: null, latencyMs: null, quality: null, state: null } })), toRow),
  )

/** GET /admin/consultations/stats. */
export async function getConsultationStats() {
  const s = await api.get<{ liveNow: number; inWaitingRoom: number; averageWaitMin: number; poorConnections: number; flaggedSessions: number; avgLatencyMs: number | null }>('/admin/consultations/stats')
  return { live: s.liveNow, waiting: s.inWaitingRoom, avgWait: s.averageWaitMin, poor: s.poorConnections, flagged: s.flaggedSessions, avgLatency: s.avgLatencyMs }
}

/** The demo nudged call metrics locally; live figures come from the server on each refresh, so there's nothing to do. */
export const tickLiveConsultations = (): Promise<boolean> => Promise.resolve(true)

/** POST /admin/consultations/:code/flag {reason}. */
export async function flagConsultation(id: string, reason: string): Promise<Consultation> {
  return toRow(await api.post<ApiConsultation>(`/admin/consultations/${encodeURIComponent(id)}/flag`, { reason }))
}

/** DELETE /admin/consultations/:code/flag. */
export async function clearFlag(id: string): Promise<Consultation> {
  return toRow(await api.del<ApiConsultation>(`/admin/consultations/${encodeURIComponent(id)}/flag`))
}

/**
 * POST /admin/consultations/:code/end {reason}. Unlike the demo (which marked the
 * call "dropped" and the appointment completed), the server ends the session; a
 * started consultation is completed, one that never started is cancelled and refunded.
 */
export async function endConsultation(id: string, reason: string): Promise<Consultation> {
  return toRow(await api.post<ApiConsultation>(`/admin/consultations/${encodeURIComponent(id)}/end`, { reason }))
}

/** GET /admin/prescriptions/:code (the view is recorded in the audit log). */
export const getPrescription = (code: string): Promise<PrescriptionDetail> => api.get<PrescriptionDetail>(`/admin/prescriptions/${encodeURIComponent(code)}`)
