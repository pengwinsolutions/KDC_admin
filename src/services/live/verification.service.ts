import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { ApplicationDocument, ApplicationQualification, ApplicationStatus, CouncilCheck, DoctorApplication, DocumentState, Gender, ListParams, Paged } from '@/types'
import { outstandingChecks } from '../mock/verification.service'
import type { DecisionInput, DoctorRegistration, HospitalDoctor, RegisteredDoctor } from '../mock/verification.service'
import { staffIds } from './reference.service'

/**
 * Admin → Verification against /admin/verifications. Panel ids are application ids.
 * Document ids are the document type (registration, qualification, photo,
 * government_id, other), which is what the review route takes.
 *
 * List rows carry each document's state (for the queue's "documents verified"
 * column) but no files, qualifications, contact details or fees (the detail has them).
 */

/** Same rule as the server: required documents, at least one qualification (each verified) and a matched council check. */
export { outstandingChecks }

interface QueueRow {
  id: number
  doctorUserId: number
  doctorCode: string
  name: string
  specialty: string | null
  city: string | null
  regNo: string | null
  council: string | null
  status: ApplicationStatus
  submittedAt: string
  slaDueAt: string
  reviewer: { id: number; name: string | null } | null
  councilCheck: CouncilCheck
  outcome: 'approved' | 'rejected' | null
  decidedAt: string | null
  /** The decision record (list rows carry it too). */
  reason?: string | null
  decidedBy?: { id: number; name: string | null } | null
  /** List rows: each document's state, without the file. */
  documents?: { type: string; label: string; required: boolean; state: 'missing' | 'review' | 'verified' | 'rejected'; file?: { id?: number; name: string; mime?: string; sizeBytes: number } | null; note?: string | null }[]
}

interface Detail extends QueueRow {
  doctor: {
    gender: string | null
    qualification: string | null
    experienceYears: number | null
    mobile: string | null
    email: string | null
    hospital: string | null
    clinicName: string | null
    clinicAddress: string | null
    locality: string | null
    languages: string[]
    fees: { video: number | null; audio: number | null; clinic: number | null }
    modes?: { video: boolean; audio: boolean; clinic: boolean }
    isApollo?: boolean
  }
  documents: { type: string; label: string; required: boolean; state: 'missing' | 'review' | 'verified' | 'rejected'; note: string | null; file: { id: number; name: string; mime: string; sizeBytes: number } | null }[]
  qualifications: { id: number; degree: string; institution: string; yearFrom: number; yearTo: number | null; state: 'pending' | 'verified' | 'rejected'; note: string | null }[]
  reason: string | null
  note: string | null
  requestMessage?: string | null
  councilNote?: string | null
  history?: { id: number; status: string; submittedAt: string; outcome: string | null; reason: string | null; decidedAt: string | null }[]
}

const size = (bytes: number) => (bytes >= 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)
const DOC_STATE: Record<Detail['documents'][number]['state'], DocumentState> = { missing: 'missing', review: 'pending', verified: 'verified', rejected: 'rejected' }

function toApplication(r: QueueRow, d?: Detail): DoctorApplication {
  const g = d?.doctor.gender
  const documents: ApplicationDocument[] = (d?.documents ?? r.documents ?? []).map((x) => ({
    id: x.type,
    label: x.label,
    file: x.file?.name ?? '',
    size: x.file ? size(x.file.sizeBytes) : '',
    state: DOC_STATE[x.state],
    note: x.note ?? undefined,
    required: x.required,
    ...(x.file?.id ? { fileId: x.file.id, mime: x.file.mime } : {}),
  }))
  const qualifications: ApplicationQualification[] = (d?.qualifications ?? []).map((q) => ({
    id: String(q.id),
    degree: q.degree,
    org: q.institution,
    years: `${q.yearFrom}–${q.yearTo ?? 'present'}`,
    state: q.state,
    note: q.note ?? undefined,
  }))
  return {
    id: String(r.id),
    doctorCode: r.doctorCode,
    doctorUserId: String(r.doctorUserId),
    isApollo: Boolean(d?.doctor.isApollo),
    name: r.name,
    gender: (g ? g.charAt(0).toUpperCase() + g.slice(1) : '') as Gender,
    specialty: r.specialty ?? '',
    qualification: d?.doctor.qualification ?? '',
    experience: d?.doctor.experienceYears ?? 0,
    mobile: d?.doctor.mobile ?? '',
    email: d?.doctor.email ?? '',
    city: r.city ?? '',
    locality: d?.doctor.locality ?? '',
    hospital: [...new Set([d?.doctor.hospital, d?.doctor.clinicName])].filter(Boolean).join(', '),
    clinicAddress: d?.doctor.clinicAddress ?? undefined,
    regNo: r.regNo ?? '',
    council: r.council ?? '',
    languages: d?.doctor.languages ?? [],
    fees: { video: d?.doctor.fees.video ?? 0, audio: d?.doctor.fees.audio ?? 0, clinic: d?.doctor.fees.clinic ?? 0 },
    submittedAt: r.submittedAt,
    slaDueAt: r.slaDueAt,
    status: r.status,
    reviewer: r.reviewer ? (r.reviewer.name ?? `Admin ${r.reviewer.id}`) : undefined,
    documents,
    qualifications,
    councilCheck: r.councilCheck,
    decision:
      r.outcome && r.decidedAt
        ? {
            outcome: r.outcome,
            reason: (d ?? r).reason ?? '',
            note: d?.note ?? undefined,
            by: (d ?? r).decidedBy ? ((d ?? r).decidedBy!.name ?? `Admin ${(d ?? r).decidedBy!.id}`) : '',
            at: r.decidedAt,
          }
        : undefined,
    linkedDoctorId: r.outcome === 'approved' ? String(r.doctorUserId) : undefined,
    ...(d
      ? {
          // A type is offered when it is switched on and has a fee (null fees otherwise show as ₹0).
          offered: Object.fromEntries((['video', 'audio', 'clinic'] as const).map((m) => [m, d.doctor.fees[m] !== null && (d.doctor.modes?.[m] ?? true)])),
          requestMessage: d.requestMessage ?? null,
          councilNote: d.councilNote ?? null,
          history: (d.history ?? []).map((h) => ({ ...h, id: String(h.id) })),
        }
      : {}),
  }
}

const SORT = { submittedAt: 'submittedAt', slaDueAt: 'slaDueAt', name: 'name', specialty: 'specialty', city: 'city', status: 'status', 'decision.by': null, 'decision.at': 'decidedAt' }

function list(stage: 'queue' | 'decision', params: ListParams): Promise<Paged<DoctorApplication>> {
  return pagedList(params, async (p) =>
    mapPage(
      await api.get<Paged<QueueRow>>('/admin/verifications', {
        ...listQuery(p, { sort: SORT, filters: { status: 'status', sla: (v) => ({ sla: v === 'breached' ? 'breached' : 'on_time' }), assigned: 'assigned', specialty: 'specialty', city: 'city' } }),
        stage,
      }),
      (r) => toApplication(r),
    ),
  )
}

/** GET /admin/verifications?stage=queue. */
export const listQueue = (params: ListParams) => list('queue', params)

/** GET /admin/verifications/stats (same fields as the panel). */
export const getQueueStats = () => api.get<{ inQueue: number; breached: number; docsRequested: number; ready: number; unassigned: number }>('/admin/verifications/stats')

/** GET /admin/verifications?stage=decision (ready, approved, rejected). */
export const listDecisions = (params: ListParams) => list('decision', params)

/** GET /admin/verifications/:id. */
export async function getApplication(id: string): Promise<DoctorApplication> {
  const d = await api.get<Detail>(`/admin/verifications/${encodeURIComponent(id)}`)
  return toApplication(d, d)
}

/** GET /files/:id/content: an uploaded document (admins with verification.view may open doctors' documents). */
export const documentFile = (fileId: number) => api.file(`/files/${encodeURIComponent(String(fileId))}/content`)

/** POST /admin/verifications/:id/assign with the reviewer's admin id (from the staff list). */
export async function assignReviewer(id: string, reviewer: string): Promise<DoctorApplication> {
  const reviewerId = staffIds.reviewers.get(reviewer)
  if (!reviewerId) throw new ApiError(`${reviewer} can’t review applications.`, 422)
  await api.post(`/admin/verifications/${encodeURIComponent(id)}/assign`, { reviewerId })
  return getApplication(id)
}

/** POST /admin/verifications/:id/documents/:type/review. Only verified or rejected can be recorded. */
export async function reviewDocument(id: string, docId: string, state: DocumentState, note?: string): Promise<DoctorApplication> {
  if (state !== 'verified' && state !== 'rejected') throw new ApiError('A document can only be marked verified or rejected.', 422)
  await api.post(`/admin/verifications/${encodeURIComponent(id)}/documents/${encodeURIComponent(docId)}/review`, { state, ...(note?.trim() ? { note: note.trim() } : {}) })
  return getApplication(id)
}

/** POST /admin/verifications/:id/qualifications/:qualificationId/review. */
export async function reviewQualification(id: string, qualificationId: string, state: DocumentState, note?: string): Promise<DoctorApplication> {
  if (state !== 'verified' && state !== 'rejected') throw new ApiError('A qualification can only be marked verified or rejected.', 422)
  await api.post(`/admin/verifications/${encodeURIComponent(id)}/qualifications/${encodeURIComponent(qualificationId)}/review`, { state, ...(note?.trim() ? { note: note.trim() } : {}) })
  return getApplication(id)
}

/**
 * The demo simulated a register lookup. There is no council API: the reviewer
 * looks the registration up and records what they found with `recordCouncilCheck`.
 */
export function runCouncilCheck(): Promise<DoctorApplication> {
  return Promise.reject(new ApiError('Check the registration in the council’s register, then record whether it matched.', 501))
}

/** POST /admin/verifications/:id/council-check: the result the reviewer found in the council's register. */
export async function recordCouncilCheck(id: string, result: 'matched' | 'mismatch', note?: string): Promise<DoctorApplication> {
  await api.post(`/admin/verifications/${encodeURIComponent(id)}/council-check`, { result, ...(note?.trim() ? { note: note.trim() } : {}) })
  return getApplication(id)
}

/** POST /admin/verifications/:id/request-documents. */
export async function requestDocuments(id: string, message: string): Promise<DoctorApplication> {
  await api.post(`/admin/verifications/${encodeURIComponent(id)}/request-documents`, { message })
  return getApplication(id)
}

let lookups: Promise<{ specialties: Map<string, number>; councils: Map<string, number> }> | null = null
/** The cached lookups; `fresh` re-reads them (an admin may have added a specialty or council in Settings since). */
function referenceIds(fresh = false) {
  if (fresh) lookups = null
  lookups ??= Promise.all([api.get<{ id: number; name: string }[]>('/public/specialties'), api.get<{ id: number; name: string }[]>('/public/councils')]).then(
    ([s, c]) => ({ specialties: new Map(s.map((x) => [x.name, x.id])), councils: new Map(c.map((x) => [x.name, x.id])) }),
    (e) => {
      lookups = null
      throw e
    },
  )
  return lookups
}

/** A council's id from its name (the admin doctor edit sends the id). */
export async function councilIdOf(name: string): Promise<number | undefined> {
  return (await referenceIds()).councils.get(name)
}

/** GET /public/councils: the councils the server knows (names; the invite sends the matching id). */
export async function listCouncilOptions(): Promise<string[]> {
  return [...(await referenceIds(true)).councils.keys()]
}

/** Uploads already stored, so saving again after a refusal doesn't store the same file twice. */
const uploads = new WeakMap<File, Record<string, number>>()
async function uploadOnce(file: File, purpose: 'doctor_document' | 'avatar'): Promise<number> {
  const done = uploads.get(file) ?? {}
  done[purpose] ??= (await api.upload(file, purpose)).id
  uploads.set(file, done)
  return done[purpose]
}

/**
 * POST /admin/doctors: the account with every registration detail and document. Complete: it goes to the
 * verification queue; else it's a draft and the doctor adds what's `missing` in the app. The doctor sets
 * their own password with "Forgot password". A hospital's login adds it under its own hospital.
 */
export async function registerDoctor(input: DoctorRegistration, forHospital = false): Promise<RegisteredDoctor> {
  const { council, specialty, additionalSpecialties, documents, ...rest } = input
  const wanted = [specialty, ...additionalSpecialties].filter(Boolean)
  let ids = await referenceIds()
  if ((council && !ids.councils.get(council)) || wanted.some((s) => !ids.specialties.get(s))) ids = await referenceIds(true)
  if (council && !ids.councils.get(council)) throw new ApiError(`${council} isn’t a council the server knows. Pick one from the list.`, 422, { councilId: ['Pick a council from the list.'] })
  const unknown = wanted.find((s) => !ids.specialties.get(s))
  if (unknown) throw new ApiError(`${unknown} isn’t a specialty the server knows. Pick one from the list.`, 422, { primarySpecialtyId: ['Pick a specialty from the list.'] })
  const files = []
  for (const d of documents) {
    const fileId = await uploadOnce(d.file, 'doctor_document').catch((e) => {
      // Say which document was refused (the server only knows it as "file").
      if (e instanceof ApiError && e.status === 422) throw new ApiError(e.message, 422, { [d.type]: e.fields.file ?? [e.message] })
      throw e
    })
    files.push({ type: d.type, fileId })
  }
  // The photograph is also the picture patients see once the doctor is approved.
  const photo = documents.find((d) => d.type === 'photo')
  const r = await api.post<{ id: number; code: string; submitted: boolean; missing: string[] }>(forHospital ? '/admin/hospital/doctors' : '/admin/doctors', {
    ...rest,
    councilId: ids.councils.get(council),
    primarySpecialtyId: ids.specialties.get(specialty),
    additionalSpecialtyIds: additionalSpecialties.map((s) => ids.specialties.get(s)),
    photoFileId: photo ? await uploadOnce(photo.file, 'avatar') : undefined,
    documents: files,
  })
  return { ...r, id: String(r.id) }
}

/** GET /admin/hospital/doctors: the doctors this hospital login added, newest first. */
export function listHospitalDoctors(params: ListParams): Promise<Paged<HospitalDoctor> & { hospital: string }> {
  return api.get('/admin/hospital/doctors', listQuery(params))
}

/** POST /admin/verifications/:id/decision (approving needs every check; the server says which are open). */
export async function decideApplication(id: string, input: DecisionInput): Promise<DoctorApplication> {
  await api.post(`/admin/verifications/${encodeURIComponent(id)}/decision`, { outcome: input.outcome, reason: input.reason, ...(input.note?.trim() ? { note: input.note.trim() } : {}) })
  return getApplication(id)
}
