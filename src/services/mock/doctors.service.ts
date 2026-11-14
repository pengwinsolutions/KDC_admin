import type { Doctor, DoctorStatus, ListParams } from '@/types'
import { audit, byId, commit, db, query, respond } from './core'

/** GET /v1/doctors */
export const listDoctors = (params: ListParams) =>
  respond(() => query(db().doctors, params, {
    search: ['name', 'id', 'regNo', 'email', 'mobile', 'hospital'],
  }))

/** GET /v1/doctors/:id */
export const getDoctor = (id: string) => respond(() => byId(db().doctors, id))

/** GET /v1/doctors/:id/activity */
export const getDoctorActivity = (id: string) =>
  respond(() => {
    const d = db()
    const appointments = d.appointments.filter((a) => a.doctorId === id)
    return {
      appointments: appointments.slice(0, 12),
      completed: appointments.filter((a) => a.status === 'completed').length,
      cancelled: appointments.filter((a) => a.status === 'cancelled').length,
      payouts: d.payouts.filter((p) => p.doctorId === id).slice(0, 6),
    }
  })

export type DoctorUpdate = Partial<Pick<Doctor, 'hospital' | 'locality' | 'mobile' | 'email' | 'commissionPct' | 'about'>> & { video?: number; audio?: number; clinic?: number }

/** PATCH /v1/doctors/:id */
export const updateDoctor = (id: string, { video, audio, clinic, ...rest }: DoctorUpdate) =>
  respond(() => {
    const row = byId(db().doctors, id)
    Object.assign(row, rest)
    row.fees = { video: video ?? row.fees.video, audio: audio ?? row.fees.audio, clinic: clinic ?? row.fees.clinic }
    commit('doctors')
    audit('Updated doctor profile', id)
    return row
  })

/** POST /v1/doctors/:id/status */
export const setDoctorStatus = (id: string, status: DoctorStatus, reason?: string) =>
  respond(() => {
    const row = byId(db().doctors, id)
    row.status = status
    row.statusReason = reason
    commit('doctors')
    audit(`Set doctor status to ${status}`, id)
    return row
  })
