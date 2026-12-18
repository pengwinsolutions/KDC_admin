import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { Appointment, AppointmentStatus, ListParams, Paged } from '@/types'
import { SPECIALTIES } from './reference.service'

/** The backend's admin appointment view (GET /admin/appointments). */
export interface ApiAppointment {
  id: string
  status: 'pending_payment' | 'requested' | 'confirmed' | 'waiting' | 'in_progress' | 'completed' | 'cancelled' | 'no_show'
  mode: Appointment['mode']
  scheduledAt: string
  durationMin: number
  isFollowUp: boolean
  reason: string | null
  patient: { code: string; memberId: number | null; name: string }
  doctor: { code: string; name: string; specialty: string | null }
  fee: number
  platformFee: number
  memberDiscount: number
  total: number
  paymentStatus: string
  paidVia: string | null
  prescriptionCode: string | null
  location: string | null
  lateMinutes: number | null
  awaitingNotes: boolean
  cancellation: { by: string | null; reason: string | null; at: string | null; lateFee: number | null; refundAmount: number | null } | null
  /** Only on GET /admin/appointments/:code. */
  history?: { from: string | null; to: string; by: string; reason: string | null; at: string }[]
}

/** Booked but not started (awaiting payment, requested, confirmed) shows as "upcoming". */
const STATUS: Record<ApiAppointment['status'], AppointmentStatus> = {
  pending_payment: 'upcoming',
  requested: 'upcoming',
  confirmed: 'upcoming',
  waiting: 'waiting',
  in_progress: 'in_progress',
  completed: 'completed',
  cancelled: 'cancelled',
  no_show: 'no_show',
}

export const toRow = (a: ApiAppointment): Appointment => ({
  id: a.id,
  patientId: a.patient.code,
  patientName: a.patient.name,
  doctorId: a.doctor.code,
  doctorName: a.doctor.name,
  specialty: a.doctor.specialty ?? '',
  mode: a.mode,
  scheduledAt: a.scheduledAt,
  durationMin: a.durationMin,
  status: STATUS[a.status],
  reason: a.reason ?? '',
  fee: a.fee,
  platformFee: a.platformFee,
  memberDiscount: a.memberDiscount,
  isFollowUp: a.isFollowUp,
  paidVia: a.paidVia ?? '',
  total: a.total,
  paymentStatus: a.paymentStatus,
  prescriptionCode: a.prescriptionCode ?? undefined,
  location: a.location ?? undefined,
  cancelReason: a.cancellation?.reason ?? undefined,
  rawStatus: a.status,
  cancellation: a.cancellation ? { by: a.cancellation.by, at: a.cancellation.at, refundAmount: a.cancellation.refundAmount, lateFee: a.cancellation.lateFee } : undefined,
  lateMinutes: a.lateMinutes,
  awaitingNotes: a.awaitingNotes,
  history: a.history,
})

/**
 * The panel filters by specialty name; the server by slug. The slug comes from the
 * loaded specialties (it survives a rename); deriving it from the name is the fallback.
 */
const slug = (name: string) =>
  SPECIALTIES.find((s) => s.name === name)?.slug ??
  name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/** A hospital's own logins have the same calls for their own doctors' visits. */
const base = (forHospital: boolean) => (forHospital ? '/admin/hospital/appointments' : '/admin/appointments')

/** GET /admin/appointments */
export const listAppointments = (params: ListParams, forHospital = false): Promise<Paged<Appointment>> =>
  pagedList(params, async (p) =>
    mapPage(
      await api.get<Paged<ApiAppointment>>(
        base(forHospital),
        listQuery(p, {
          sort: { scheduledAt: 'scheduledAt', fee: 'fee', status: 'status', id: null, patientName: null, doctorName: null, specialty: null, mode: null },
          filters: {
            // "Upcoming" rows are pending_payment, requested and confirmed: the server's upcoming window (still to come) covers them.
            status: (v) => (v === 'upcoming' ? { window: 'upcoming' } : { status: v }),
            specialty: (v) => ({ specialty: slug(v) }),
          },
        }),
      ),
      toRow,
    ),
  )

/** GET /admin/appointments/summary: today's counts. "Upcoming" is every confirmed booking still to come, not just today's; "unclosed" is every past visit nobody closed (absent on older servers). */
export async function getAppointmentSummary() {
  const s = await api.get<{ today: number; waiting: number; inProgress: number; completedToday: number; cancelledOrNoShow: number; pendingPayment: number; upcoming: number; unclosed?: number }>('/admin/appointments/summary')
  return { total: s.today, waiting: s.waiting, inProgress: s.inProgress, completed: s.completedToday, upcoming: s.upcoming, cancelled: s.cancelledOrNoShow, unclosed: s.unclosed }
}

/** GET /admin/appointments/:code (the view is recorded in the audit log). */
export async function getAppointment(id: string): Promise<Appointment> {
  return toRow(await api.get<ApiAppointment>(`/admin/appointments/${encodeURIComponent(id)}`))
}

/** The platform's wall clock (India): the server takes a local date and time. */
const IST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** POST /admin/appointments/:code/reschedule {date, time}. Only confirmed or waiting appointments move (409 otherwise). */
export async function rescheduleAppointment(id: string, scheduledAt: string): Promise<Appointment> {
  const parts = Object.fromEntries(IST.formatToParts(new Date(scheduledAt)).map((p) => [p.type, p.value]))
  return toRow(await api.post<ApiAppointment>(`/admin/appointments/${encodeURIComponent(id)}/reschedule`, { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` }))
}

/** POST /admin/appointments/:code/cancel {reason}: cancels and refunds in full. */
export async function cancelAppointment(id: string, reason: string): Promise<Appointment> {
  return toRow(await api.post<ApiAppointment>(`/admin/appointments/${encodeURIComponent(id)}/cancel`, { reason }))
}

/** POST /admin/appointments/:code/status {status, reason?}: only "completed" and "no_show", after the start time. */
export async function setAppointmentStatus(id: string, status: Appointment['status'], reason?: string): Promise<Appointment> {
  if (status !== 'completed' && status !== 'no_show') throw new ApiError('Only “completed” and “no-show” can be set by hand. Not available yet.', 501)
  return toRow(await api.post<ApiAppointment>(`/admin/appointments/${encodeURIComponent(id)}/status`, { status, reason: reason || undefined }))
}

/** One bookable time on a doctor's day (GET /public/doctors/:code/slots). */
export interface DoctorSlot {
  time: string
  period: string
  startsAt: string
  available: boolean
}

/** The doctor's slots on one day for this kind of consultation; past and blocked times are left out. */
export async function getDoctorSlots(doctorCode: string, date: string, mode: Appointment['mode']): Promise<{ slots: DoctorSlot[]; onLeave: boolean }> {
  const res = await api.get<{ slots: DoctorSlot[]; onLeave: boolean }>(`/public/doctors/${encodeURIComponent(doctorCode)}/slots?date=${date}&mode=${mode}`)
  return { slots: res.slots ?? [], onLeave: Boolean(res.onLeave) }
}

/** Another doctor who could take a visit over. */
export interface ReplacementDoctor {
  code: string
  name: string
  specialty: string | null
  fee: number
  freeAtCurrentTime: boolean
  nextSlot: string | null
}

/** GET /admin/appointments/:code/replacement-doctors: same specialty only, who is free at its time first. */
export const listReplacementDoctors = (id: string, q: string, forHospital = false): Promise<ReplacementDoctor[]> =>
  api.get<ReplacementDoctor[]>(`${base(forHospital)}/${encodeURIComponent(id)}/replacement-doctors${q ? `?q=${encodeURIComponent(q)}` : ''}`)

/** POST /admin/appointments/:code/change-doctor {doctorCode, date?, time?}: without a time it keeps the current one. */
export async function changeAppointmentDoctor(id: string, doctorCode: string, at?: { date: string; time: string }, forHospital = false): Promise<Appointment> {
  return toRow(await api.post<ApiAppointment>(`${base(forHospital)}/${encodeURIComponent(id)}/change-doctor`, { doctorCode, ...at }))
}
