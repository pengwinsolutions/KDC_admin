import { ApiError } from '@/lib/api/errors'
import { api, saveBlob } from '@/lib/api/http'
import { listQuery, mapPage, pagedList, type ListMapping } from '@/lib/api/list'
import type {
  Appointment,
  ConsultMode,
  DoctorBulkAction,
  DoctorCommission,
  DoctorDetail,
  DoctorDocumentRow,
  DoctorDuty,
  DoctorFinance,
  DoctorPerformance,
  DoctorPractice,
  DoctorQualificationRow,
  DoctorReviews,
  DoctorRow,
  DoctorScheduleSummary,
  DoctorScheduleInput,
  DoctorTimeOffInput,
  DoctorStats,
  DoctorStatus,
  DoctorVerificationRecord,
  DoctorVerificationStatus,
  ListParams,
  Paged,
  PatientBulkResult,
  PatientNote,
  PatientTimelineEntry,
} from '@/types'
import type { DoctorUpdate, QualificationInput } from '../mock/doctors.service'
import { councilIdOf } from './verification.service'
import { listAppointments } from './appointments.service'

/**
 * Admin → Doctors against /admin/doctors. Panel ids are the doctor's account id.
 * List rows come with mobile and email masked (revealDoctorContact shows one, audited);
 * the detail is full and each view is audited. Money figures are null without payouts.view.
 */

interface Row {
  id: number
  code: string | null
  name: string | null
  specialty: string | null
  qualification: string | null
  experienceYears: number | null
  city: string | null
  locality: string | null
  hospital: string | null
  regNo: string | null
  council: string | null
  mobile: string | null
  email: string | null
  contactMasked?: boolean
  fees: Record<ConsultMode, number | null>
  modes: Record<ConsultMode, boolean>
  commission: DoctorCommission
  isApollo?: boolean
  rating: number
  reviews: number
  consults: number
  consults30d: number
  cancellationRate90d: number | null
  noShowRate90d: number | null
  noShowRate30d: number | null
  status: DoctorPractice | null
  statusReason: string | null
  verificationStatus: DoctorVerificationStatus | null
  hiddenReasons?: string[]
  accountStatus?: DoctorRow['accountStatus']
  onDuty: boolean
  duty: DoctorDuty
  nextSlotAt: string | null
  earnings30d: { gross: number; net: number } | null
  pendingPayout: number | null
  verifiedAt: string | null
  lastActiveAt: string | null
  createdAt: string
}

interface Detail extends Row {
  notes: number
  application: { id: number; status: string; submittedAt: string; slaDueAt: string; decidedAt: string | null } | null
  documents: (Omit<DoctorDocumentRow, 'file'> & { file: { id: number; name: string; sizeBytes: number; mime: string } | null })[]
  profile: {
    title: string | null
    gender: string | null
    subSpecialty: string | null
    specialty: { id: number; name: string } | null
    languages: string[]
    about: string | null
    freeFollowUp: boolean
    clinicName: string | null
    clinicAddress: string | null
    pincode: string | null
    clinicPhone: string | null
    qualifications: { id: number; degree: string; institution: string; yearFrom: number; yearTo: number | null; state: string; note: string | null }[]
  }
  schedule: { slotMinutes: number }
}

let specialtyIds: Promise<Map<string, number>> | null = null
/** Specialty name → id, for the specialty filter and the edit form. */
export function specialtyIdOf(name: string): Promise<number | undefined> {
  specialtyIds ??= api.get<{ id: number; name: string }[]>('/public/specialties').then(
    (rows) => new Map(rows.map((s) => [s.name, s.id])),
    (e) => {
      specialtyIds = null
      throw e
    },
  )
  return specialtyIds.then((m) => m.get(name))
}

/** GET /public/specialties, for the edit form. */
export async function listSpecialtyOptions(): Promise<{ id: number | null; name: string }[]> {
  return api.get<{ id: number; name: string }[]>('/public/specialties')
}

function toRow(r: Row): DoctorRow {
  return {
    id: String(r.id),
    code: r.code ?? String(r.id),
    name: r.name ?? (r.contactMasked ? `Doctor ${r.code ?? r.id}` : (r.mobile ?? `Doctor ${r.id}`)),
    specialty: r.specialty ?? '',
    qualification: r.qualification ?? '',
    experience: r.experienceYears,
    city: r.city ?? '',
    locality: r.locality ?? '',
    hospital: r.hospital ?? '',
    regNo: r.regNo ?? '',
    council: r.council ?? '',
    mobile: r.mobile ?? '',
    email: r.email ?? '',
    contactMasked: Boolean(r.contactMasked),
    fees: r.fees,
    modes: r.modes,
    commission: r.commission,
    isApollo: Boolean(r.isApollo),
    rating: r.rating,
    reviews: r.reviews,
    consults: r.consults,
    consults30d: r.consults30d,
    cancellationRate90d: r.cancellationRate90d,
    noShowRate90d: r.noShowRate90d,
    noShowRate30d: r.noShowRate30d,
    status: r.status ?? 'applicant',
    statusReason: r.statusReason ?? undefined,
    verificationStatus: r.verificationStatus ?? 'draft',
    hiddenReasons: r.hiddenReasons,
    accountStatus: r.accountStatus,
    duty: r.duty,
    onDuty: r.onDuty,
    nextSlotAt: r.nextSlotAt,
    earnings30d: r.earnings30d,
    pendingPayout: r.pendingPayout,
    verifiedAt: r.verifiedAt,
    lastActiveAt: r.lastActiveAt,
    joinedAt: r.createdAt,
  }
}

const qualification = (q: Detail['profile']['qualifications'][number]): DoctorQualificationRow => ({ ...q, id: String(q.id) })

function toDetail(d: Detail): DoctorDetail {
  const g = d.profile.gender
  return {
    ...toRow(d),
    title: d.profile.title,
    gender: g ? g.charAt(0).toUpperCase() + g.slice(1) : '',
    subSpecialty: d.profile.subSpecialty,
    specialtyId: d.profile.specialty?.id ?? null,
    languages: d.profile.languages,
    about: d.profile.about ?? '',
    freeFollowUp: d.profile.freeFollowUp,
    clinic: { name: d.profile.clinicName, address: d.profile.clinicAddress, pincode: d.profile.pincode, phone: d.profile.clinicPhone },
    slotMinutes: d.schedule.slotMinutes,
    qualifications: d.profile.qualifications.map(qualification),
    noteCount: d.notes ?? 0,
    application: d.application ? { ...d.application, id: String(d.application.id) } : null,
  }
}

/** Panel list params → GET /admin/doctors (and /export). Every sort and filter is on the server. */
const MAPPING: ListMapping = {
  sort: { name: 'name', joinedAt: 'joined', rating: 'rating', consults: 'consults', experience: 'experience', fee: 'fee', earnings: 'earnings', lastActiveAt: 'lastActive', noShowRate: 'noShowRate', status: null, city: null, nextSlotAt: null },
  filters: { specialty: null, view: null },
}

async function query(p: ListParams) {
  const q = listQuery(p, MAPPING)
  const specialty = p.filters?.specialty
  if (specialty) {
    const id = await specialtyIdOf(specialty)
    if (!id) return null
    q.specialtyId = id
  }
  return q
}

/** GET /admin/doctors: masked contacts, computed columns, server-side search, filters and sorts. */
export function listDoctors(params: ListParams): Promise<Paged<DoctorRow>> {
  return pagedList(params, async (p) => {
    const q = await query(p)
    if (!q) return { rows: [], total: 0, page: p.page, pageSize: p.pageSize }
    return mapPage(await api.get<Paged<Row>>('/admin/doctors', q), toRow)
  })
}

/** GET /admin/doctors/stats */
export function getDoctorStats(): Promise<DoctorStats> {
  return api.get<DoctorStats>('/admin/doctors/stats')
}

/** POST /admin/doctors/:id/reveal-contact (audited). */
export async function revealDoctorContact(id: string): Promise<{ mobile: string; email: string }> {
  const r = await api.post<{ mobile: string | null; email: string | null }>(`/admin/doctors/${encodeURIComponent(id)}/reveal-contact`)
  return { mobile: r.mobile ?? '', email: r.email ?? '' }
}

/** GET /admin/doctors/export: the server's CSV (needs doctors.approve; audited). */
export async function exportDoctors(params: ListParams): Promise<{ rows: number; name: string }> {
  const q = (await query({ ...params, page: 1, pageSize: 1 })) ?? {}
  delete q.page
  delete q.limit
  const { blob, name } = await api.file('/admin/doctors/export', q)
  const rows = Math.max(0, (await blob.text()).split('\r\n').filter(Boolean).length - 1)
  const file = name ?? 'kdc-doctors.csv'
  saveBlob(blob, file)
  return { rows, name: file }
}

/** POST /admin/doctors/bulk: each row on its own; failures come back with the reason. */
export async function bulkDoctors(ids: string[], action: DoctorBulkAction, opts: { reason?: string; pct?: number | null } = {}): Promise<PatientBulkResult> {
  const r = await api.post<{ done: number[]; failed: { id: number; message: string }[] }>('/admin/doctors/bulk', {
    ids: ids.map(Number),
    action,
    ...(opts.reason ? { reason: opts.reason } : {}),
    ...(action === 'set_commission' ? { pct: opts.pct ?? null } : {}),
  })
  return { done: r.done.map(String), failed: r.failed.map((f) => ({ id: String(f.id), message: f.message })) }
}

/** GET /admin/doctors/:id (each view is audited by the server). */
export async function getDoctor(id: string): Promise<DoctorDetail> {
  return toDetail(await api.get<Detail>(`/admin/doctors/${encodeURIComponent(id)}`))
}

export function getDoctorPerformance(id: string): Promise<DoctorPerformance> {
  return api.get<DoctorPerformance>(`/admin/doctors/${encodeURIComponent(id)}/performance`)
}

/** null when the admin can't see finance (payouts.view). */
export function getDoctorFinance(id: string): Promise<DoctorFinance | null> {
  return api.get<DoctorFinance | null>(`/admin/doctors/${encodeURIComponent(id)}/finance`)
}

export async function getDoctorSchedule(id: string): Promise<DoctorScheduleSummary> {
  const r = await api.get<{ schedule: Omit<DoctorScheduleSummary, 'weeklyHours' | 'upcomingBlocks' | 'recentBlocks' | 'week' | 'nextSlots'>; weeklyHours: number; upcomingBlocks: (DoctorScheduleSummary['upcomingBlocks'][number] & { id: number })[]; recentBlocks: (DoctorScheduleSummary['recentBlocks'][number] & { id: number })[]; days: DoctorScheduleSummary['week']; nextSlots: DoctorScheduleSummary['nextSlots'] }>(
    `/admin/doctors/${encodeURIComponent(id)}/schedule`,
  )
  return { ...r.schedule, weeklyHours: r.weeklyHours, upcomingBlocks: r.upcomingBlocks.map((b) => ({ ...b, id: String(b.id) })), recentBlocks: r.recentBlocks.map((b) => ({ ...b, id: String(b.id) })), week: r.days, nextSlots: r.nextSlots }
}

/** PUT /admin/doctors/:id/schedule: the weekly consultation timings (audited; booked appointments stay). */
export async function saveDoctorSchedule(id: string, input: DoctorScheduleInput): Promise<void> {
  await api.put(`/admin/doctors/${encodeURIComponent(id)}/schedule`, input)
}

/** POST /admin/doctors/:id/time-off: appointments inside it are cancelled and refunded in full. */
export function addDoctorTimeOff(id: string, input: DoctorTimeOffInput): Promise<{ cancelledAppointments: string[] }> {
  return api.post<{ cancelledAppointments: string[] }>(`/admin/doctors/${encodeURIComponent(id)}/time-off`, input)
}

export async function removeDoctorTimeOff(id: string, blockId: string): Promise<void> {
  await api.del(`/admin/doctors/${encodeURIComponent(id)}/time-off/${encodeURIComponent(blockId)}`)
}

export async function listDoctorReviews(id: string, page = 1, rating?: number): Promise<DoctorReviews> {
  const r = await api.get<DoctorReviews & { rows: (DoctorReviews['rows'][number] & { id: number })[] }>(`/admin/doctors/${encodeURIComponent(id)}/reviews`, { page, limit: 20, ...(rating ? { rating } : {}) })
  return { ...r, rows: r.rows.map((x) => ({ ...x, id: String(x.id) })) }
}

/** PATCH /admin/doctors/:id/reviews/:reviewId: hide a review from patients, or show it again (audited). */
export async function setDoctorReviewPublished(id: string, reviewId: string, published: boolean): Promise<void> {
  await api.patch(`/admin/doctors/${encodeURIComponent(id)}/reviews/${encodeURIComponent(reviewId)}`, { published })
}

export async function getDoctorVerification(id: string): Promise<DoctorVerificationRecord> {
  const r = await api.get<{ status: DoctorVerificationStatus; verifiedAt: string | null; documents: Detail['documents']; qualifications: Detail['profile']['qualifications']; cycles: (DoctorVerificationRecord['cycles'][number] & { id: number })[] }>(`/admin/doctors/${encodeURIComponent(id)}/verification`)
  return {
    status: r.status,
    verifiedAt: r.verifiedAt,
    documents: r.documents.map((d) => ({ ...d, file: d.file ? { ...d.file, id: String(d.file.id) } : null })),
    qualifications: r.qualifications.map(qualification),
    cycles: r.cycles.map((c) => ({ ...c, id: String(c.id) })),
  }
}

export async function getDoctorTimeline(id: string, page: number, includeViews: boolean): Promise<Paged<PatientTimelineEntry>> {
  const r = await api.get<Paged<PatientTimelineEntry & { actor: { id: number | null; name: string | null; type: string } | null }>>(`/admin/doctors/${encodeURIComponent(id)}/timeline`, { page, limit: 25, ...(includeViews ? {} : { views: 'false' }) })
  return { ...r, rows: r.rows.map((e) => ({ ...e, actor: e.actor ? { name: e.actor.name, type: e.actor.type } : null })) }
}

interface NoteRow {
  id: number
  body: string
  pinned: boolean
  author: { id: number; name: string | null } | null
  createdAt: string
}
const toNote = (n: NoteRow): PatientNote => ({ id: String(n.id), body: n.body, pinned: n.pinned, author: n.author?.name ?? (n.author ? 'Staff member' : null), createdAt: n.createdAt })

export async function listDoctorNotes(id: string): Promise<PatientNote[]> {
  const r = await api.get<Paged<NoteRow>>(`/admin/doctors/${encodeURIComponent(id)}/notes`, { limit: 100 })
  return r.rows.map(toNote)
}

export async function addDoctorNote(id: string, body: string, pinned = false): Promise<PatientNote> {
  return toNote(await api.post<NoteRow>(`/admin/doctors/${encodeURIComponent(id)}/notes`, { body, pinned }))
}

export async function setDoctorNotePinned(id: string, noteId: string, pinned: boolean): Promise<PatientNote> {
  return toNote(await api.patch<NoteRow>(`/admin/doctors/${encodeURIComponent(id)}/notes/${encodeURIComponent(noteId)}`, { pinned }))
}

/** The admin appointments list filtered to this doctor (by code). */
export function listDoctorAppointments(doctor: Pick<DoctorRow, 'id' | 'code'>, params: ListParams): Promise<Paged<Appointment>> {
  return listAppointments({ ...params, filters: { ...params.filters, doctor: doctor.code } })
}

/** PATCH /admin/doctors/:id: practice details, contact, commission override and fees (null = not offered / default). */
export async function updateDoctor(id: string, input: DoctorUpdate): Promise<DoctorDetail> {
  const specialtyId = input.specialty ? await specialtyIdOf(input.specialty) : undefined
  const councilId = input.council ? await councilIdOf(input.council) : undefined
  if (input.council && !councilId) throw new ApiError('Unknown council. Reload the page and choose again.', 422)
  const body = {
    ...(input.title !== undefined ? { title: input.title || null } : {}),
    ...(specialtyId ? { primarySpecialtyId: specialtyId } : {}),
    ...(input.hospital !== undefined ? { hospital: input.hospital || null } : {}),
    ...(input.locality !== undefined ? { locality: input.locality || null } : {}),
    ...(input.city !== undefined ? { city: input.city || null } : {}),
    ...(input.about !== undefined ? { about: input.about || null } : {}),
    ...(input.email !== undefined ? { email: input.email || null } : {}),
    ...(input.mobile !== undefined ? { mobile: input.mobile } : {}),
    ...(input.commissionPct !== undefined ? { commissionPct: input.commissionPct } : {}),
    ...(input.isApollo !== undefined ? { isApollo: input.isApollo } : {}),
    ...(input.fees && Object.keys(input.fees).length ? { fees: input.fees } : {}),
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.gender !== undefined ? { gender: input.gender } : {}),
    ...(input.regNo !== undefined ? { regNo: input.regNo } : {}),
    ...(councilId ? { councilId } : {}),
    ...(input.qualification !== undefined ? { qualification: input.qualification } : {}),
    ...(input.subSpecialty !== undefined ? { subSpecialty: input.subSpecialty || null } : {}),
    ...(input.experienceYears !== undefined ? { experienceYears: input.experienceYears } : {}),
    ...(input.languages !== undefined ? { languages: input.languages } : {}),
    ...(input.clinicName !== undefined ? { clinicName: input.clinicName || null } : {}),
    ...(input.clinicAddress !== undefined ? { clinicAddress: input.clinicAddress || null } : {}),
    ...(input.pincode !== undefined ? { pincode: input.pincode || null } : {}),
    ...(input.clinicPhone !== undefined ? { clinicPhone: input.clinicPhone || null } : {}),
    ...(input.modes && Object.keys(input.modes).length ? { modes: input.modes } : {}),
    ...(input.freeFollowUp !== undefined ? { freeFollowUp: input.freeFollowUp } : {}),
  }
  return toDetail(await api.patch<Detail>(`/admin/doctors/${encodeURIComponent(id)}`, body))
}

/** PUT /admin/doctors/:id/qualifications: replaces the itemised list (also after approval; audited). */
export async function replaceDoctorQualifications(id: string, items: QualificationInput[]): Promise<DoctorDetail> {
  return toDetail(await api.put<Detail>(`/admin/doctors/${encodeURIComponent(id)}/qualifications`, { items }))
}

/** POST /admin/users/:id/block {reason} (signs the doctor out; audited), or /activate to lift a block. */
export async function setDoctorAccountBlocked(id: string, blocked: boolean, reason?: string): Promise<DoctorDetail> {
  if (blocked) await api.post(`/admin/users/${encodeURIComponent(id)}/block`, { reason: reason?.trim() || 'Blocked by an administrator' })
  else await api.post(`/admin/users/${encodeURIComponent(id)}/activate`)
  return getDoctor(id)
}

/** POST /admin/doctors/:id/status. A reason is needed for anything but active; suspending cancels upcoming appointments with refunds. */
export async function setDoctorStatus(id: string, status: DoctorStatus, reason?: string): Promise<DoctorDetail> {
  return toDetail(await api.post<Detail>(`/admin/doctors/${encodeURIComponent(id)}/status`, { status, ...(status === 'active' ? {} : { reason: reason?.trim() || 'Changed by an administrator' }) }))
}
