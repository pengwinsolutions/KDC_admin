/**
 * Consultations in the patient web portal: the doctor directory, booking (hold, then pay
 * through features/patient-portal/checkout.ts), managing appointments and joining the call.
 * The same endpoints and payloads as the patient app (KDC_patient_app/src/services/live:
 * doctors.ts, appointments.ts, consultations.ts, flows-care.ts).
 */
import { api } from '@/lib/api/http'
import { API_URL } from '@/lib/api/config'
import type { AppointmentView } from './patient'
import type { DocumentKind, DocumentRow } from './patient-account'

const enc = encodeURIComponent

export type ConsultMode = 'video' | 'audio' | 'clinic'
export const MODES: ConsultMode[] = ['video', 'audio', 'clinic']

/* ---------------------------------------------------------------- rules */

export interface CareRules {
  platformFee: number
  freeCancelMinutes: number
  lateCancelFeePercent: number
  bookingHorizonDays: number
  waitingRoomOpensMinutes: number
  slotHoldMinutes: number
  doctorLateRefundMinutes: number
  freeFollowUpDays: number
  /** False when the server has no payment gateway set up (`payments: null` in /config/public). */
  paymentsOnline: boolean
  /** KDC+ Plus members book consultations free, with nothing to pay (Settings → healthcare). */
  memberFreeConsultations: boolean
}

/** The app's defaults until the server's rules load. */
export const DEFAULT_RULES: CareRules = { platformFee: 49, freeCancelMinutes: 60, lateCancelFeePercent: 50, bookingHorizonDays: 60, waitingRoomOpensMinutes: 10, slotHoldMinutes: 10, doctorLateRefundMinutes: 15, freeFollowUpDays: 7, paymentsOnline: true, memberFreeConsultations: false }

/**
 * Minutes after the start when the doctor (or KDC+) may mark an unattended appointment missed
 * (Settings → noShowAfterMinutes; not in the patient's public config, so the server default).
 */
export const NO_SHOW_AFTER_MINUTES = 10

let rulesLoad: Promise<CareRules> | null = null
/** GET /config/public?app=patient (once per page load). */
export function loadCareRules(): Promise<CareRules> {
  rulesLoad ??= api
    .get<{ rules?: Partial<Record<keyof CareRules, unknown>>; payments?: unknown }>('/config/public', { app: 'patient' })
    .then((cfg) => {
      const r = { ...DEFAULT_RULES }
      for (const k of Object.keys(r) as (keyof CareRules)[]) {
        const v = cfg?.rules?.[k]
        if (typeof v === 'number' && k !== 'paymentsOnline') (r as Record<string, unknown>)[k] = v
      }
      if (typeof cfg?.rules?.memberFreeConsultations === 'boolean') r.memberFreeConsultations = cfg.rules.memberFreeConsultations
      // `payments` is null until Cashfree is set up (Admin → Settings → Integrations).
      if (cfg && 'payments' in cfg) r.paymentsOnline = cfg.payments !== null
      return r
    })
    .catch(() => {
      rulesLoad = null
      return DEFAULT_RULES
    })
  return rulesLoad
}

/* ---------------------------------------------------------------- directory */

export interface DoctorRow {
  code: string
  name: string
  title: string | null
  gender: string | null
  photoUrl: string | null
  qualification: string | null
  specialty: { name: string; slug: string; practitionerTitle: string | null } | null
  subSpecialty: string | null
  experienceYears: number | null
  languages: string[]
  hospital: string | null
  locality: string | null
  city: string | null
  fees: Record<ConsultMode, number | null>
  modes: ConsultMode[]
  rating: number
  reviews: number
  consults: number
  onLeave: boolean
  availableToday: boolean
  availableNow: boolean
  nextSlot?: { date: string; time: string; startsAt: string } | null
}

export interface DoctorDetail extends DoctorRow {
  about: string | null
  regNo: string | null
  council: string | null
  qualifications: { degree: string; institution: string; yearFrom: number | null; yearTo: number | null }[]
  clinic: { name: string | null; address: string | null; city: string | null; pincode: string | null } | null
  freeFollowUp?: boolean
}

export interface SpecialtyView {
  id: number
  name: string
  slug: string
  practitionerTitle: string | null
  icon: string | null
  doctorCount: number
}

export type SortKey = 'relevance' | 'rating' | 'experience' | 'fee'
export type AvailabilityFilter = 'now' | 'today' | 'tomorrow' | 'week' | ''

export interface DoctorSearch {
  q?: string
  specialty?: string
  mode?: ConsultMode | ''
  languages?: string[]
  gender?: 'male' | 'female' | ''
  experienceMin?: number
  experienceMax?: number
  feeMin?: number
  feeMax?: number
  availability?: AvailabilityFilter
  sort?: SortKey
  /** The patient's city: its doctors come first. */
  near?: string
}

/** A server photo path as a URL the browser can load (served by the API origin). */
export function photoSrc(path: string | null | undefined): string | null {
  if (!path) return null
  if (/^https?:\/\//.test(path)) return path
  const origin = API_URL.replace(/\/api\/v\d+\/?$/, '')
  return path.startsWith('/api/') ? `${origin}${path}` : `${API_URL}/${path.replace(/^\/+/, '')}`
}

/**
 * GET /public/doctors with the app's filters. "Tomorrow" and "Next 7 days" have no server filter:
 * the next slot decides (as in the app). `tomorrowIso` is tomorrow's IST date.
 */
export async function searchDoctors(s: DoctorSearch, tomorrowIso: string): Promise<DoctorRow[]> {
  const page = await api.get<{ rows: DoctorRow[] }>('/public/doctors', {
    q: s.q?.trim() || undefined,
    specialty: s.specialty || undefined,
    mode: s.mode || undefined,
    languages: s.languages?.length ? s.languages.join(',') : undefined,
    gender: s.gender || undefined,
    experienceMin: s.experienceMin || undefined,
    experienceMax: s.experienceMax,
    feeMin: s.feeMin || undefined,
    feeMax: s.feeMax,
    availability: s.availability === 'now' || s.availability === 'today' ? s.availability : undefined,
    sort: s.sort ?? 'relevance',
    near: s.near?.trim() || undefined,
    limit: 50,
  })
  const rows = page?.rows ?? []
  if (s.availability === 'tomorrow') return rows.filter((d) => d.availableToday || d.nextSlot?.date === tomorrowIso)
  if (s.availability === 'week') {
    // Today plus the next six days, in IST (YYYY-MM-DD compares as text).
    const [y, m, d] = tomorrowIso.split('-').map(Number)
    const last = new Date(Date.UTC(y, m - 1, d + 5)).toISOString().slice(0, 10)
    return rows.filter((r) => !r.onLeave && (r.availableToday || (r.nextSlot ? r.nextSlot.date <= last : false)))
  }
  return rows
}

export const listSpecialties = () => api.get<SpecialtyView[]>('/public/specialties')
export const getDoctor = (code: string) => api.get<DoctorDetail>(`/public/doctors/${enc(code)}`)

export interface ReviewsView {
  rating: number
  reviews: number
  rows: { rating: number; tags: string[]; note: string | null; createdAt: string }[]
}
export const getReviews = (code: string) => api.get<ReviewsView>(`/public/doctors/${enc(code)}/reviews`, { limit: 50 })

export const listSavedDoctors = () => api.get<DoctorRow[]>('/patient/saved-doctors')
export const setSavedDoctor = (code: string, saved: boolean) =>
  saved ? api.put<DoctorRow[]>(`/patient/saved-doctors/${enc(code)}`) : api.del<DoctorRow[]>(`/patient/saved-doctors/${enc(code)}`)

/* ---------------------------------------------------------------- availability */

export interface DayAvailability {
  date: string
  weekday: number
  freeSlots: number
  closed: boolean
}
export interface Slot {
  time: string
  period: 'Morning' | 'Afternoon' | 'Evening'
  startsAt: string
  available: boolean
}

export const getAvailability = (code: string, mode: ConsultMode, from: string, days: number) =>
  api.get<{ onLeave: boolean; days: DayAvailability[] }>(`/public/doctors/${enc(code)}/availability`, { from, days: Math.min(31, Math.max(1, days)), mode })

export const getSlots = (code: string, mode: ConsultMode, date: string) =>
  api.get<{ date: string; slotMinutes: number; onLeave: boolean; slots: Slot[] }>(`/public/doctors/${enc(code)}/slots`, { date, mode })

/* ---------------------------------------------------------------- membership (read) */

export interface MembershipRates {
  active: boolean
  consultations: number
}

/** Membership changes rarely: reuse one answer for a minute across screens instead of asking on every page. */
const PLUS_TTL_MS = 60_000
let rateLoad: { at: number; p: Promise<MembershipRates> } | null = null
let headlineLoad: { at: number; p: Promise<number> } | null = null

/** The patient's KDC+ Plus rate for consultations (GET /patient/membership), 0 without an active plan. */
export async function getConsultRate(): Promise<MembershipRates> {
  if (!rateLoad || Date.now() - rateLoad.at > PLUS_TTL_MS) {
    const p = api.get<{ status: string; rates?: { consultations?: number } }>('/patient/membership').then(
      (m) => {
        const active = m?.status === 'active'
        return { active, consultations: active ? Number(m?.rates?.consultations ?? 0) : 0 }
      },
      () => {
        rateLoad = null
        return { active: false, consultations: 0 }
      },
    )
    rateLoad = { at: Date.now(), p }
  }
  return rateLoad.p
}

/** The best plan's headline discount (for the "Save ₹X with KDC+ Plus" line), capped for consultations. */
export async function getPlusHeadline(): Promise<number> {
  if (!headlineLoad || Date.now() - headlineLoad.at > PLUS_TTL_MS) {
    const p = api.get<{ plans: { discountPct: number }[]; caps?: { consultations?: number } }>('/public/membership/plans').then(
      (r) => {
        if (!r?.plans?.length) return 0
        const best = Math.max(...r.plans.map((x) => Number(x.discountPct) || 0))
        return Math.min(best, r.caps?.consultations ?? best)
      },
      () => {
        headlineLoad = null
        return 0
      },
    )
    headlineLoad = { at: Date.now(), p }
  }
  return headlineLoad.p
}

/**
 * The member saving on a fee exactly as the server bills it (backend commerce-ops:
 * `rupees(fee × pct / 100)`, i.e. the saving is rounded to the rupee, not the price).
 */
export const memberSaving = (amount: number, pct: number) => (pct ? Math.round((amount * pct) / 100) : 0)

/* ---------------------------------------------------------------- appointments */

/** The server's appointment view, with the fields the app reads beyond patient.ts. */
export interface ConsultAppointment extends Omit<AppointmentView, 'doctor'> {
  endTime?: string
  lateMinutes: number | null
  doctor: (NonNullable<AppointmentView['doctor']> & { photoUrl?: string | null }) | null
  holdExpiresAt: string | null
  paymentRequired: boolean
  feedback: { rating: number; tags: string[]; note: string | null } | null
  canCancel: boolean
  canReschedule: boolean
  /** The patient is waiting and the doctor hasn't joined: rescheduling is free. */
  doctorLate?: boolean
  canGiveFeedback: boolean
  /** The call has ended and the doctor is still writing the notes: over for the patient (listed under Completed). */
  awaitingNotes?: boolean
  /** Status changes, on GET /patient/appointments/:code only. */
  history?: { from: string | null; to: string; by: string; reason: string | null; at: string }[]
}

/** How many times the patient may move one appointment (backend MAX_PATIENT_RESCHEDULES). */
export const MAX_PATIENT_RESCHEDULES = 3
/** Times the patient has moved this appointment, from its history (detail view only). */
export const patientReschedules = (a: Pick<ConsultAppointment, 'history'>) => (a.history ?? []).filter((h) => h.by === 'patient' && /^Rescheduled by the patient/.test(h.reason ?? '')).length

export type Scope = 'upcoming' | 'completed' | 'cancelled'

/**
 * A slot hold that was never paid for and was then cancelled (it lapsed, or the patient gave up
 * on paying). Not an appointment the patient had, so not listed as a cancellation.
 */
export const isAbandonedHold = (a: Pick<ConsultAppointment, 'status' | 'paymentStatus'>) => a.status === 'cancelled' && a.paymentStatus === 'unpaid'

/** One tab of appointments. Unpaid holds aren't appointments yet: they lapse unless paid. */
export async function listConsultAppointments(scope: Scope): Promise<ConsultAppointment[]> {
  const r = await api.get<{ rows: ConsultAppointment[] }>('/patient/appointments', { scope, limit: 50 })
  return (r?.rows ?? []).filter((a) => a.status !== 'pending_payment' && !isAbandonedHold(a))
}

/** Slots held for payment that haven't lapsed (the server allows only a few at once). */
export async function listOpenHolds(): Promise<ConsultAppointment[]> {
  const r = await api.get<{ rows: ConsultAppointment[] }>('/patient/appointments', { scope: 'upcoming', limit: 50 })
  const now = Date.now()
  return (r?.rows ?? []).filter((a) => a.status === 'pending_payment' && (!a.holdExpiresAt || Date.parse(a.holdExpiresAt) > now))
}

export const getConsultAppointment = (code: string) => api.get<ConsultAppointment>(`/patient/appointments/${enc(code)}`)

/** Holds the slot for payment and prices it (fee, member discount, platform fee): POST /patient/appointments. */
export const holdAppointment = (b: { doctorCode: string; memberId: number; mode: ConsultMode; date: string; time: string; reason?: string }) =>
  api.post<ConsultAppointment>('/patient/appointments', { doctorCode: b.doctorCode, memberId: b.memberId, mode: b.mode, date: b.date, time: b.time, ...(b.reason?.trim() ? { reason: b.reason.trim() } : {}) })

export interface CancelQuote {
  free: boolean
  freeUntil: string
  lateFee: number
  refundAmount: number | null
}

export async function cancellationQuote(code: string): Promise<CancelQuote> {
  const q = await api.get<CancelQuote>(`/patient/appointments/${enc(code)}/cancellation`)
  return { ...q, lateFee: Number(q.lateFee) || 0, refundAmount: q.refundAmount === null ? null : Number(q.refundAmount) }
}

export const cancelAppointment = (code: string, reason?: string) =>
  api.post<ConsultAppointment>(`/patient/appointments/${enc(code)}/cancel`, reason?.trim() ? { reason: reason.trim() } : {})

export const rescheduleAppointment = (code: string, date: string, time: string) =>
  api.post<ConsultAppointment>(`/patient/appointments/${enc(code)}/reschedule`, { date, time })

/** The tags the server accepts (FeedbackDto), in the app's order. */
export const FEEDBACK_TAGS = ['Explained clearly', 'On time', 'Listened well', 'Would recommend']

export const sendFeedback = (code: string, f: { rating: number; tags: string[]; note: string }) =>
  api.post(`/patient/appointments/${enc(code)}/feedback`, { rating: f.rating, tags: f.tags, ...(f.note.trim() ? { note: f.note.trim() } : {}) })

/* ---------------------------------------------------------------- the consultation */

export interface SessionView {
  code: string
  appointmentCode: string
  mode: ConsultMode
  state: 'waiting' | 'live' | 'dropped' | 'ended'
  appointmentStatus: string
  scheduledAt: string
  /** Changes if KDC+ gives the visit to another doctor while the patient waits. */
  doctorCode?: string
  patientInRoom: boolean
  doctorJoined: boolean
  /** The doctor hasn't joined a few minutes past the start: the patient may reschedule for free. */
  doctorLate?: boolean
  startedAt: string | null
  endedAt: string | null
  elapsedSeconds: number | null
}

/** What the browser needs to join the call: one person, one consultation's room. LiveKit or VideoSDK (roomId = the VideoSDK meetingId); the call screen branches on `provider`. */
export interface MediaCredentials {
  provider: 'livekit' | 'videosdk' | (string & {})
  url: string
  roomId: string
  token: string
  expiresAt: string
  participantId?: string
  mode?: 'video' | 'audio'
}

export interface JoinResult {
  session: SessionView
  /** null until calls are set up on the server (Admin → Settings → Integrations). */
  media: MediaCredentials | null
  mediaUnavailableReason: string | null
}

export const getSession = (code: string) => api.get<SessionView>(`/patient/consultations/${enc(code)}`)
export const joinSession = (code: string) => api.post<JoinResult>(`/patient/consultations/${enc(code)}/join`, {})
export const leaveSession = (code: string) => api.post(`/patient/consultations/${enc(code)}/leave`, {})
/** Tells the server the call dropped or came back (shown to the doctor and on the admin monitor). */
export const reportConnection = (code: string, event: 'dropped' | 'reconnected') => api.post(`/patient/consultations/${enc(code)}/connection`, { event })

/* ---------------------------------------------------------------- reports shared for a visit */

export interface VisitDocument {
  id: number
  kind: DocumentKind
  title: string
  file: DocumentRow['file']
  sharedAt: string
  /** When the doctor first opened it. */
  viewedAt: string | null
}
export interface VisitDocuments {
  documents: VisitDocument[]
  /** Reports can be added or removed until the consultation ends. */
  canEdit: boolean
  max: number
}
/** A new file, or a document already in the health records. */
export type ReportChoice = { title: string; kind: DocumentKind } & ({ file: File } | { documentId: number })

const visitPath = (code: string) => `/patient/appointments/${enc(code)}/documents`
export const listVisitDocuments = (code: string) => api.get<VisitDocuments>(visitPath(code))
/** Shares it with the appointment's doctor; a new file is also kept in the health records. */
export async function shareWithVisit(code: string, r: ReportChoice) {
  if ('documentId' in r) return api.post<VisitDocuments>(visitPath(code), { documentId: r.documentId })
  const f = await api.upload(r.file, 'patient_document')
  return api.post<VisitDocuments>(visitPath(code), { fileId: f.id, title: r.title.trim(), kind: r.kind })
}
/** Takes it off the appointment; it stays in the health records. */
export const unshareFromVisit = (code: string, documentId: number) => api.del<VisitDocuments>(`${visitPath(code)}/${documentId}`)
