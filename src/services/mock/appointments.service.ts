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
export const listAppointments = (params: ListParams) =>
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
