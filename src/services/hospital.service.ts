import { api } from '@/lib/api/http'
import { listQuery, pagedList } from '@/lib/api/list'
import type { Appointment, ConsultMode, ListParams, Paged } from '@/types'
import { toRow, type ApiAppointment } from './live/appointments.service'
import type { InvitationOutcome } from './mock/adminUsers.service'

/**
 * The Hospital panel (GET /admin/hospital/…): always the signed-in login's own hospital.
 * The demo has no hospital logins, so this has no demo version.
 */

export interface HospitalPeriod {
  from: string
  to: string
}

export interface BusinessFigures {
  appointments: number
  upcoming: number
  completed: number
  cancelled: number
  noShows: number
  /** Fees earned, KDC+'s commission on them, and what is left for the doctors. */
  gross: number
  commission: number
  net: number
}

export interface HospitalBusiness {
  hospital: string
  totals: BusinessFigures
  /** Days with visits only, newest first. */
  days: { date: string; appointments: number; completed: number; cancelled: number; noShows: number }[]
  modes: (BusinessFigures & { mode: ConsultMode })[]
  doctors: (BusinessFigures & { code: string; name: string; specialty: string | null })[]
}

export interface HospitalDoctorDetail {
  code: string
  name: string
  specialty: string | null
  status: string
  verificationStatus: string
  mobile: string | null
  email: string | null
  qualification: string | null
  experienceYears: number | null
  regNo: string | null
  languages: string[]
  fees: { video: number | null; clinic: number | null }
  clinic: string | null
  rating: { average: number; count: number }
  onDuty: boolean
  weeklyHours: number
  days: { weekday: number; sessions: { from: string; to: string }[] }[]
  timeOff: { fromDate: string; toDate: string; allDay: boolean; startTime: string | null; endTime: string | null }[]
  last30Days: { completed: number; cancelled: number; noShows: number; avgDurationMinutes: number | null }
}

export interface AuditRow {
  code: string
  name: string
  specialty: string | null
  scheduledMinutes: number
  consultedMinutes: number
  completed: number
  averageMinutes: number | null
  late: number
  missed: number
  cancelledByDoctor: number
  noShows: number
  /** null: no visits were due. */
  onTimePct: number | null
  short: number
  unclosed: number
  withoutRecords: number
  prescriptions: number
  /** Published reviews written in the period. */
  rating: { average: number; count: number } | null
  openFindings: number
}

export interface AuditSession {
  code: string
  doctor: string
  mode: ConsultMode
  status: string
  scheduledAt: string
  doctorJoinedAt: string | null
  startedAt: string | null
  endedAt: string | null
  minutes: number | null
  lateMinutes: number | null
  missed: boolean
  cancelledByDoctor: boolean
  short: boolean
  unclosed: boolean
  /** Whether the doctor saved notes or sent a prescription, never what they say. */
  notes: boolean
  prescription: boolean
  cancelledBy: string | null
  paid: number
  refunded: number
  paymentStatus: string
  finding: FindingStatus | null
}

export type FindingStatus = 'open' | 'answered' | 'closed'
export interface HospitalFinding {
  code: string
  doctor: string
  doctorCode: string
  booking: string | null
  scheduledAt: string | null
  category: string
  severity: 'low' | 'medium' | 'high'
  status: FindingStatus
  dueOn: string | null
  overdue: boolean
  raisedAt: string
  steps: { step: 'raised' | 'answered' | 'reopened' | 'closed'; note: string; at: string; by: string | null }[]
}
export interface FindingCounts {
  open: number
  answered: number
  overdue: number
}

export interface DoctorActivity {
  id: number
  at: string
  doctor: string | null
  by: 'doctor' | 'kdc'
  action: string
  onDuty: boolean | null
  fields: string[]
  fees: Record<string, [number | null, number | null]>
  dates: { from: string; to: string } | null
  cancelledVisits: number
  status: { from: string; to: string } | null
}

export interface DoctorChange {
  id: number
  at: string
  booking: string
  scheduledAt: string
  from: string
  to: string
  by: string | null
}

export interface DoctorRegistration {
  code: string
  name: string
  specialty: string | null
  regNo: string | null
  status: string
  verificationStatus: string
  verifiedAt: string | null
  addedAt: string
  documents: { type: string; label: string; required: boolean; state: 'missing' | 'review' | 'verified' | 'rejected' }[]
}

export interface HospitalWeek {
  hospital: string
  from: string
  to: string
  rows: {
    code: string
    name: string
    specialty: string | null
    status: string
    onDuty: boolean
    break: { from: string; to: string } | null
    /** Seven days; `timeOff` is 'day' when the whole day is off. */
    days: { date: string; sessions: { from: string; to: string }[]; timeOff: 'day' | { from: string; to: string }[] }[]
  }[]
}

const range = (p: HospitalPeriod) => `from=${p.from}&to=${p.to}`

export const getHospitalBusiness = (p: HospitalPeriod) => api.get<HospitalBusiness>(`/admin/hospital/business?${range(p)}`)

export interface HospitalEarning {
  id: number
  booking: string
  doctor: string
  scheduledAt: string
  kind: 'consultation' | 'no_show' | 'late_cancel' | 'reversal'
  gross: number
  commissionPct: number
  commission: number
  net: number
  /** cleared: payable, not paid out yet. */
  status: 'processing' | 'cleared' | 'paid' | 'reversed'
  paidAt: string | null
}
export const listHospitalEarnings = (p: HospitalPeriod, params: ListParams): Promise<Paged<HospitalEarning>> => pagedList(params, (q) => api.get('/admin/hospital/business/earnings', { ...listQuery(q), ...p }))

export type NeedsDoctor = Appointment & { why: 'unavailable' | 'not_joined' | 'off_duty' | 'hours' }
export const getNeedsDoctor = async (): Promise<NeedsDoctor[]> =>
  (await api.get<{ rows: (ApiAppointment & { why: NeedsDoctor['why'] })[] }>('/admin/hospital/business/needs-doctor')).rows.map((r) => ({ ...toRow(r), why: r.why }))
export const getHospitalDoctor = (code: string) => api.get<HospitalDoctorDetail>(`/admin/hospital/doctors/${encodeURIComponent(code)}`)
export const getHospitalWeek = (from: string) => api.get<HospitalWeek>(`/admin/hospital/schedules?from=${from}`)
export const getHospitalAudit = (p: HospitalPeriod) => api.get<{ hospital: string; rows: AuditRow[] }>(`/admin/hospital/audit?${range(p)}`)
export const listAuditSessions = (p: HospitalPeriod, params: ListParams): Promise<Paged<AuditSession>> =>
  pagedList(params, (q) => api.get('/admin/hospital/audit/consultations', { ...listQuery(q), ...p }))

export const listDoctorActivity = (p: HospitalPeriod, params: ListParams): Promise<Paged<DoctorActivity>> => pagedList(params, (q) => api.get('/admin/hospital/audit/doctor-activity', { ...listQuery(q), ...p }))
export const getDoctorChanges = (p: HospitalPeriod) => api.get<{ rows: DoctorChange[] }>(`/admin/hospital/audit/doctor-changes?${range(p)}`)
export const getRegistrations = () => api.get<{ rows: DoctorRegistration[] }>('/admin/hospital/audit/registrations')

/** audit: the Audit team's findings; business: the Business team's requests. The Doctors team answers both. */
export type FindingKind = 'audit' | 'business'
const RAISED = { audit: '/admin/hospital/audit/findings', business: '/admin/hospital/business/requests' }
const TO_ANSWER = '/admin/hospital/findings'
/** `raiser`: read by the team that raises them, else by the Doctors team; each has its own permission. */
export const listFindings = (kind: FindingKind, raiser: boolean, params: ListParams): Promise<Paged<HospitalFinding>> => pagedList(params, (q) => api.get(raiser ? RAISED[kind] : TO_ANSWER, { ...listQuery(q), team: kind }))
export const getFindingCounts = async (kind: FindingKind, raiser: boolean) => (await api.get<{ counts: FindingCounts }>(`${raiser ? RAISED[kind] : TO_ANSWER}?limit=1&team=${kind}`)).counts
export const raiseFinding = (kind: FindingKind, body: { doctor?: string; booking?: string; category: string; severity: string; dueOn?: string; note: string }) => api.post<HospitalFinding>(RAISED[kind], body)
export const answerFinding = (code: string, note: string) => api.post<HospitalFinding>(`${TO_ANSWER}/${code}/answer`, { note })
export const closeFinding = (kind: FindingKind, code: string, note: string) => api.post<HospitalFinding>(`${RAISED[kind]}/${code}/close`, { note })
export const reopenFinding = (kind: FindingKind, code: string, note: string) => api.post<HospitalFinding>(`${RAISED[kind]}/${code}/reopen`, { note })

export interface HospitalFees {
  code: string
  name: string
  specialty: string | null
  status: string
  qualification: string | null
  experienceYears: number | null
  /** null: not offered. */
  video: number | null
  clinic: number | null
  freeFollowUp: boolean
  commissionPct: number
}

export interface HospitalLeave {
  id: number
  code: string
  name: string
  specialty: string | null
  fromDate: string
  toDate: string
  allDay: boolean
  startTime: string | null
  endTime: string | null
  /** Started already. */
  now: boolean
}

export interface HospitalReview {
  id: number
  doctor: string
  rating: number
  tags: string[]
  note: string | null
  at: string
}

export interface HospitalActivity {
  id: number
  at: string
  employee: string | null
  action: string
  target: string | null
}

export const getHospitalFees = () => api.get<{ hospital: string; rows: HospitalFees[] }>('/admin/hospital/fees')
export const getHospitalLeave = () => api.get<{ hospital: string; rows: HospitalLeave[] }>('/admin/hospital/leave')
export const listHospitalReviews = (params: ListParams): Promise<Paged<HospitalReview>> => pagedList(params, (q) => api.get('/admin/hospital/reviews', listQuery(q)))
export const listHospitalActivity = (params: ListParams): Promise<Paged<HospitalActivity>> => pagedList(params, (q) => api.get('/admin/hospital/audit/activity', listQuery(q)))

export interface HospitalRole {
  id: number
  name: string
  description: string
  permissions: string[]
  /** Made by this hospital; the others are KDC+'s ready-made ones and can't be changed. */
  own: boolean
  employees: number
}

export interface HospitalEmployee {
  id: number
  name: string | null
  email: string | null
  mobile: string | null
  status: 'pending' | 'active' | 'blocked' | 'deactivated'
  role: { id: number; name: string } | null
  lastLoginAt: string | null
  manageable: boolean
}

export interface HospitalTeam {
  hospital: string
  roles: HospitalRole[]
  employees: HospitalEmployee[]
}

const TEAM = '/admin/hospital/team'
export const getHospitalTeam = () => api.get<HospitalTeam>(TEAM)
export const createHospitalRole = (body: { name: string; description: string; permissions: string[] }) => api.post<HospitalTeam>(`${TEAM}/roles`, body)
export const updateHospitalRole = (id: number, body: { name: string; description: string; permissions: string[] }) => api.patch<HospitalTeam>(`${TEAM}/roles/${id}`, body)
export const deleteHospitalRole = (id: number) => api.del(`${TEAM}/roles/${id}`)
export const addHospitalEmployee = (body: { name: string; email: string; mobile?: string; password?: string; roleId: number }) => api.post<HospitalEmployee & { invitation: InvitationOutcome | null }>(`${TEAM}/employees`, body)
export const updateHospitalEmployee = (id: number, body: { name: string; mobile: string | null; roleId?: number }) => api.patch<HospitalEmployee>(`${TEAM}/employees/${id}`, body)
export const disableHospitalEmployee = (id: number, reason: string) => api.post(`${TEAM}/employees/${id}/block`, { reason })
export const enableHospitalEmployee = (id: number) => api.post(`${TEAM}/employees/${id}/activate`)
export const resendHospitalInvite = (id: number) => api.post<InvitationOutcome>(`${TEAM}/employees/${id}/resend-invite`)
