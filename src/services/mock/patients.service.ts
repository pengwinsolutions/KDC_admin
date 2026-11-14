import type { ListParams, Patient, PatientStatus } from '@/types'
import { nowIso } from '@/lib/clock'
import { audit, byId, commit, db, nextId, query, respond } from './core'

/** GET /v1/patients */
export const listPatients = (params: ListParams) =>
  respond(() => query(db().patients, params, {
    search: ['name', 'id', 'mobile', 'email', 'city'],
    filter: { membership: (r, v) => (v === 'member') === r.isMember },
  }))

/** GET /v1/patients/:id */
export const getPatient = (id: string) => respond(() => byId(db().patients, id))

/** GET /v1/patients/:id/activity */
export const getPatientActivity = (id: string) =>
  respond(() => {
    const d = db()
    return {
      appointments: d.appointments.filter((a) => a.patientId === id).slice(0, 12),
      orders: d.orders.filter((o) => o.patientId === id).slice(0, 8),
      bookings: d.bookings.filter((b) => b.patientId === id).slice(0, 8),
      transactions: d.transactions.filter((t) => t.patientId === id).slice(0, 12),
      membership: d.members.find((m) => m.patientId === id) ?? null,
    }
  })

export interface PatientInput {
  name: string
  age: number
  gender: Patient['gender']
  blood: string
  mobile: string
  email: string
  city: string
  conditions?: string
  allergies?: string
}

const list = (s?: string) => (s ?? '').split(',').map((x) => x.trim()).filter(Boolean)

/** POST /v1/patients */
export const createPatient = (input: PatientInput) =>
  respond(() => {
    const d = db()
    const row: Patient = {
      ...input, id: `KDC-PT-${nextId('', d.patients).padStart(7, '0')}`, conditions: list(input.conditions), allergies: list(input.allergies), family: [],
      registeredAt: nowIso(), lastActiveAt: nowIso(), consults: 0, status: 'active', isMember: false,
    }
    d.patients.unshift(row)
    commit('patients')
    audit('Created patient', row.id)
    return row
  })

/** PATCH /v1/patients/:id */
export const updatePatient = (id: string, input: PatientInput) =>
  respond(() => {
    const row = byId(db().patients, id)
    Object.assign(row, input, { conditions: list(input.conditions), allergies: list(input.allergies) })
    commit('patients')
    audit('Updated patient', id)
    return row
  })

/** POST /v1/patients/:id/status */
export const setPatientStatus = (id: string, status: PatientStatus, reason?: string) =>
  respond(() => {
    const row = byId(db().patients, id)
    row.status = status
    row.suspendReason = status === 'suspended' ? reason : undefined
    commit('patients')
    audit(status === 'suspended' ? 'Suspended patient' : 'Reactivated patient', id)
    return row
  })

/** POST /v1/patients/:id/notify */
export const notifyPatient = (id: string, title: string) =>
  respond(() => {
    audit(`Sent notification "${title}"`, id)
    return true
  })
