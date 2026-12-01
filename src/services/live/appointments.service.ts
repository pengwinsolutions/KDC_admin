import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { Appointment, AppointmentStatus, ListParams, Paged } from '@/types'

/** The backend's admin appointment view (GET /admin/appointments). */
interface ApiAppointment {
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
  cancellation: { reason: string | null } | null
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

const toRow = (a: ApiAppointment): Appointment => ({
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
})

/** The panel filters by specialty name; the server by slug ("General Medicine" → "general-medicine"). */
const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/** GET /admin/appointments */
export const listAppointments = (params: ListParams): Promise<Paged<Appointment>> =>
  pagedList(params, async (p) =>
    mapPage(
      await api.get<Paged<ApiAppointment>>(
        '/admin/appointments',
        listQuery(p, {
          sort: { scheduledAt: 'scheduledAt', fee: 'fee', status: 'status', id: null, patientName: null, doctorName: null, specialty: null, mode: null },
          filters: {
            status: (v) => (v === 'upcoming' ? { status: 'confirmed' } : { status: v }),
            specialty: (v) => ({ specialty: slug(v) }),
          },
        }),
      ),
      toRow,
    ),
  )

/** GET /admin/appointments/summary: today's counts. "Upcoming" is every confirmed booking still to come, not just today's. */
export async function getAppointmentSummary() {
  const s = await api.get<{ today: number; waiting: number; inProgress: number; completedToday: number; cancelledOrNoShow: number; pendingPayment: number; upcoming: number }>('/admin/appointments/summary')
  return { total: s.today, waiting: s.waiting, inProgress: s.inProgress, completed: s.completedToday, upcoming: s.upcoming, cancelled: s.cancelledOrNoShow }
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

/** POST /admin/appointments/:code/status: only "completed" and "no_show", after the start time. */
export async function setAppointmentStatus(id: string, status: Appointment['status']): Promise<Appointment> {
  if (status !== 'completed' && status !== 'no_show') throw new ApiError('Only “completed” and “no-show” can be set by hand. Not available yet.', 501)
  return toRow(await api.post<ApiAppointment>(`/admin/appointments/${encodeURIComponent(id)}/status`, { status }))
}
