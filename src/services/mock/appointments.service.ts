import type { Appointment, ListParams } from '@/types'
import { nowIso, nowMs, DAY } from '@/lib/clock'
import { audit, byId, commit, db, query, respond } from './core'

const window: Record<string, (t: number, now: number) => boolean> = {
  today: (t, now) => Math.abs(t - now) < DAY && new Date(t).toDateString() === new Date(now).toDateString(),
  upcoming: (t, now) => t >= now,
  week: (t, now) => t >= now - 7 * DAY && t <= now,
  month: (t, now) => t >= now - 30 * DAY && t <= now,
}

/** GET /v1/appointments */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- the demo has no hospital logins
export const listAppointments = (params: ListParams, forHospital = false) =>
  respond(() => query(db().appointments, params, {
    search: ['id', 'patientName', 'doctorName', 'specialty', 'reason'],
    filter: { window: (r, v) => window[v]?.(new Date(r.scheduledAt).getTime(), nowMs()) ?? true },
  }))

/** GET /v1/appointments/summary */
export const getAppointmentSummary = () =>
  respond(() => {
    const today = db().appointments.filter((a) => window.today(new Date(a.scheduledAt).getTime(), nowMs()))
    return {
      total: today.length,
      waiting: today.filter((a) => a.status === 'waiting').length,
      inProgress: today.filter((a) => a.status === 'in_progress').length,
      completed: today.filter((a) => a.status === 'completed').length,
      upcoming: today.filter((a) => a.status === 'upcoming').length,
      cancelled: today.filter((a) => a.status === 'cancelled' || a.status === 'no_show').length,
      unclosed: undefined as number | undefined,
    }
  })

/** GET /v1/appointments/:id */
export const getAppointment = (id: string) => respond(() => byId(db().appointments, id))

/** POST /v1/appointments/:id/reschedule */
export const rescheduleAppointment = (id: string, scheduledAt: string) =>
  respond(() => {
    const row = byId(db().appointments, id)
    row.scheduledAt = scheduledAt
    row.status = 'upcoming'
    row.cancelReason = undefined
    commit('appointments')
    audit('Rescheduled appointment', id)
    return row
  })

/** POST /v1/appointments/:id/cancel. Refunds the linked payment. */
export const cancelAppointment = (id: string, reason: string) =>
  respond(() => {
    const d = db()
    const row = byId(d.appointments, id)
    row.status = 'cancelled'
    row.cancelReason = reason
    const tx = d.transactions.find((t) => t.ref === id && t.status === 'paid')
    if (tx) {
      tx.status = 'refunded'
      tx.refundedAt = nowIso()
      tx.refundReason = reason
    }
    commit('appointments', 'transactions')
    audit('Cancelled appointment and refunded', id)
    return row
  })

/** PATCH /v1/appointments/:id/status */
export const setAppointmentStatus = (id: string, status: Appointment['status'], reason?: string) =>
  respond(() => {
    const row = byId(db().appointments, id)
    row.status = status
    commit('appointments')
    audit(reason ? `Set appointment status to ${status}: ${reason}` : `Set appointment status to ${status}`, id)
    return row
  })

export interface DoctorSlot {
  time: string
  period: string
  startsAt: string
  available: boolean
}

/** Demo: every half hour from 09:00 to 13:00 and 17:00 to 21:00, a few taken. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- same signature as the live service
export const getDoctorSlots = (_doctorCode: string, date: string, _mode: Appointment['mode']) =>
  respond(() => {
    const slots: DoctorSlot[] = []
    for (const [from, to, period] of [[9, 13, 'morning'], [17, 21, 'evening']] as const)
      for (let m = from * 60; m < to * 60; m += 30) {
        const time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
        const startsAt = new Date(`${date}T${time}:00+05:30`).toISOString()
        if (Date.parse(startsAt) > nowMs()) slots.push({ time, period, startsAt, available: m % 90 !== 0 })
      }
    return { slots, onLeave: false }
  })

/** Another doctor who could take a visit over. */
export interface ReplacementDoctor {
  code: string
  name: string
  specialty: string | null
  fee: number
  freeAtCurrentTime: boolean
  nextSlot: string | null
}

/** Demo: every other active doctor of the specialty, free at the visit's time. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- the demo has no hospital logins
export const listReplacementDoctors = (id: string, q: string, forHospital = false) =>
  respond((): ReplacementDoctor[] => {
    const a = byId(db().appointments, id)
    return db()
      .doctors.filter((d) => d.id !== a.doctorId && d.status === 'active' && d.specialty === a.specialty && d.name.toLowerCase().includes(q.toLowerCase()))
      .map((d) => ({ code: d.id, name: d.name, specialty: d.specialty, fee: d.fees[a.mode], freeAtCurrentTime: true, nextSlot: null }))
  })

/** POST /v1/appointments/:id/change-doctor */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- the demo has no hospital logins
export const changeAppointmentDoctor = (id: string, doctorCode: string, at?: { date: string; time: string }, forHospital = false) =>
  respond(() => {
    const row = byId(db().appointments, id)
    const d = byId(db().doctors, doctorCode)
    Object.assign(row, { doctorId: d.id, doctorName: d.name, specialty: d.specialty, ...(at ? { scheduledAt: new Date(`${at.date}T${at.time}:00+05:30`).toISOString(), status: 'upcoming' } : {}) })
    commit('appointments')
    audit(`Changed the doctor to ${d.name}`, id)
    return row
  })
