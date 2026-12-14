import { api, saveBlob } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { can } from '@/store/session.store'
import { listQuery, mapPage, pagedList, type ListMapping } from '@/lib/api/list'
import type { FamilyMember, Gender, ListParams, Paged, Patient, PatientBulkResult, PatientDetail, PatientDocument, PatientAddressInput, PatientMedical, PatientMedicalInput, PatientMemberInput, PatientNote, PatientStats, PatientStatus, PatientTimelineEntry } from '@/types'
import type * as mock from '../mock/patients.service'
import { listAppointments } from './appointments.service'
import { listBookings } from './labs.service'
import { listMembers } from './membership.service'
import { listTransactions } from './payments.service'
import { listOrders } from './pharmacy.service'
import type { PatientInput } from '../mock/patients.service'

/**
 * Admin → Patients against /admin/patients. Panel ids are the patient's account id
 * (the backend's `id`), which also blocks and activates the account.
 *
 * List rows come with mobile and email masked; revealPatientContact shows one row's
 * (audited). The detail view returns full values and is audited as a record view.
 */

type UserStatus = 'pending' | 'active' | 'blocked' | 'deactivated'

interface Row {
  id: number
  code: string | null
  name: string | null
  mobile: string | null
  email: string | null
  contactMasked?: boolean
  city: string | null
  state?: string | null
  mobileNetwork?: string | null
  gender: string | null
  age: number | null
  bloodGroup: string | null
  status: UserStatus
  blockReason: string | null
  profileCompleted: boolean
  familyCount: number
  consults: number
  appointments: number
  orders: number
  labBookings: number
  lifetimeValue: number
  isMember: boolean
  memberPlan: string | null
  lastActivityAt: string | null
  lastLoginAt: string | null
  createdAt: string
}

interface MedicalRow {
  heightCm: number | null
  weightKg: number | null
  allergies: string[]
  conditions: string[]
  medications: string[]
  surgeries: string[]
  emergencyContact: { name: string; relation: string; mobile: string } | null
}

interface Detail extends Row {
  members: { id: number; isSelf: boolean; name: string; relation: string; age: number; dob?: string; gender: string; bloodGroup: string | null; medical: MedicalRow }[]
  addresses: { id: number; label: string; line: string; area: string; city: string | null; pincode: string; phone: string; isDefault: boolean }[]
  documents: number
  notes: number
  consentAt: string | null
  membership: PatientDetail['membership']
  access: PatientDetail['access']
}

const STATUS: Record<UserStatus, PatientStatus> = { pending: 'active', active: 'active', blocked: 'suspended', deactivated: 'inactive' }
const STATUS_QUERY: Record<PatientStatus, UserStatus> = { active: 'active', suspended: 'blocked', inactive: 'deactivated' }

/** "male" → "Male". "other" has no panel value and is shown as written. */
const gender = (g: string | null) => (g ? (g.charAt(0).toUpperCase() + g.slice(1)) as Gender : ('' as Gender))
const blood = (b: string | null) => (b ?? '').replace('-', '−')
const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Panel list params → GET /admin/patients (and /export) query. Every sort and filter is on the server. */
const MAPPING: ListMapping = {
  sort: { name: 'name', registeredAt: 'createdAt', lastActiveAt: 'lastActivityAt', city: 'city', age: 'age', consults: 'consults', lifetimeValue: 'lifetimeValue', status: null },
  filters: {
    status: (v) => ({ status: STATUS_QUERY[v as PatientStatus] }),
    gender: (v) => ({ gender: v.toLowerCase() }),
    view: null,
  },
}

function toPatient(r: Row): Patient {
  return {
    id: String(r.id),
    code: r.code ?? undefined,
    name: r.name ?? (r.contactMasked ? `Patient ${r.code ?? r.id}` : (r.mobile ?? `Patient ${r.id}`)),
    age: r.age ?? 0,
    gender: gender(r.gender),
    blood: blood(r.bloodGroup),
    mobile: r.mobile ?? '',
    email: r.email ?? '',
    contactMasked: Boolean(r.contactMasked),
    city: r.city ?? '',
    state: r.state ?? undefined,
    mobileNetwork: r.mobileNetwork ?? undefined,
    conditions: [],
    allergies: [],
    family: [],
    registeredAt: r.createdAt,
    lastActiveAt: r.lastActivityAt ?? r.lastLoginAt ?? r.createdAt,
    lastActivityAt: r.lastActivityAt,
    lastLoginAt: r.lastLoginAt,
    consults: r.consults ?? 0,
    lifetimeValue: r.lifetimeValue ?? 0,
    status: STATUS[r.status],
    isMember: Boolean(r.isMember),
    memberPlan: r.memberPlan,
    familyCount: r.familyCount ?? 0,
    appointmentCount: r.appointments ?? 0,
    orderCount: r.orders ?? 0,
    labBookingCount: r.labBookings ?? 0,
    profileCompleted: r.profileCompleted,
    suspendReason: r.blockReason ?? undefined,
  }
}

function toDetail(d: Detail): PatientDetail {
  const base = toPatient(d)
  const self = d.members.find((m) => m.isSelf)
  const family: FamilyMember[] = d.members.filter((m) => !m.isSelf).map((m) => ({ name: m.name, relation: title(m.relation), age: m.age, gender: gender(m.gender), blood: blood(m.bloodGroup) }))
  const medical: PatientMedical[] = d.members.map((m) => ({ memberId: String(m.id), dob: m.dob, name: m.name, relation: title(m.relation), isSelf: m.isSelf, age: m.age, gender: title(m.gender), blood: blood(m.bloodGroup), ...m.medical }))
  return {
    ...base,
    dob: self?.dob ?? null,
    conditions: self?.medical.conditions ?? [],
    allergies: self?.medical.allergies ?? [],
    family,
    medical,
    addresses: d.addresses.map((a) => ({ id: String(a.id), label: a.label, line: a.line, area: a.area, city: a.city ?? '', pincode: a.pincode, phone: a.phone, isDefault: a.isDefault })),
    consentAt: d.consentAt,
    documentCount: d.documents,
    noteCount: d.notes ?? 0,
    membership: d.membership,
    access: d.access,
  }
}

/** GET /admin/patients: masked contacts, server-side search, filters and sorts. */
export function listPatients(params: ListParams): Promise<Paged<Patient>> {
  return pagedList(params, async (p) => mapPage(await api.get<Paged<Row>>('/admin/patients', listQuery(p, MAPPING)), toPatient))
}

/** GET /admin/patients/stats: the KPI strip. */
export function getPatientStats(): Promise<PatientStats> {
  return api.get<PatientStats>('/admin/patients/stats')
}

/** POST /admin/patients/:id/reveal-contact: the full mobile and email (audited). */
export async function revealPatientContact(id: string): Promise<{ mobile: string; email: string }> {
  const r = await api.post<{ mobile: string | null; email: string | null }>(`/admin/patients/${encodeURIComponent(id)}/reveal-contact`)
  return { mobile: r.mobile ?? '', email: r.email ?? '' }
}

/** GET /admin/patients/export: the server's CSV of every matching patient (audited, needs patients.approve). */
export async function exportPatients(params: ListParams): Promise<{ rows: number; name: string }> {
  const query = listQuery({ ...params, page: 1, pageSize: 1 }, MAPPING)
  delete query.page
  delete query.limit
  const { blob, name } = await api.file('/admin/patients/export', query)
  const rows = Math.max(0, (await blob.text()).split('\r\n').filter(Boolean).length - 1)
  const file = name ?? 'kdc-patients.csv'
  saveBlob(blob, file)
  return { rows, name: file }
}

/** POST /admin/patients/bulk: each row on its own; failures come back with the reason. */
export async function bulkPatients(ids: string[], action: 'suspend' | 'reactivate', reason?: string): Promise<PatientBulkResult> {
  const r = await api.post<{ done: number[]; failed: { id: number; message: string }[] }>('/admin/patients/bulk', { ids: ids.map(Number), action, ...(reason ? { reason } : {}) })
  return { done: r.done.map(String), failed: r.failed.map((f) => ({ id: String(f.id), message: f.message })) }
}

/** GET /admin/patients/:id (each view is audited by the server). */
export async function getPatient(id: string): Promise<PatientDetail> {
  return toDetail(await api.get<Detail>(`/admin/patients/${encodeURIComponent(id)}`))
}

/** GET /admin/patients/:id/timeline: audit entries and lifecycle events, newest first. */
export async function getPatientTimeline(id: string, page: number, includeViews: boolean): Promise<Paged<PatientTimelineEntry>> {
  const r = await api.get<Paged<PatientTimelineEntry & { actor: { id: number | null; name: string | null; type: string } | null }>>(`/admin/patients/${encodeURIComponent(id)}/timeline`, { page, limit: 25, ...(includeViews ? {} : { views: 'false' }) })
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

/** GET /admin/patients/:id/notes: internal notes, pinned first. */
export async function listPatientNotes(id: string): Promise<PatientNote[]> {
  const r = await api.get<Paged<NoteRow>>(`/admin/patients/${encodeURIComponent(id)}/notes`, { limit: 100 })
  return r.rows.map(toNote)
}

/** POST /admin/patients/:id/notes (audited without the text). */
export async function addPatientNote(id: string, body: string, pinned = false): Promise<PatientNote> {
  return toNote(await api.post<NoteRow>(`/admin/patients/${encodeURIComponent(id)}/notes`, { body, pinned }))
}

/** PATCH /admin/patients/:id/notes/:noteId {pinned}. */
export async function setPatientNotePinned(id: string, noteId: string, pinned: boolean): Promise<PatientNote> {
  return toNote(await api.patch<NoteRow>(`/admin/patients/${encodeURIComponent(id)}/notes/${encodeURIComponent(noteId)}`, { pinned }))
}

interface DocRow {
  id: number
  kind: string
  title: string
  memberName: string | null
  file: { id: number; name: string; mime: string; sizeBytes: number }
  createdAt: string
}

/** GET /admin/patients/:id/documents. */
export async function listPatientDocuments(id: string): Promise<PatientDocument[]> {
  const r = await api.get<Paged<DocRow>>(`/admin/patients/${encodeURIComponent(id)}/documents`, { limit: 100 })
  return r.rows.map((d) => ({ id: String(d.id), title: d.title, kind: d.kind, memberName: d.memberName, fileId: String(d.file.id), fileName: d.file.name, mime: d.file.mime, sizeBytes: d.file.sizeBytes, createdAt: d.createdAt }))
}

/** GET /files/:id/content, handed to the browser. */
export async function openPatientDocument(doc: PatientDocument): Promise<void> {
  const { blob, name } = await api.file(`/files/${encodeURIComponent(doc.fileId)}/content`)
  saveBlob(blob, name ?? doc.fileName)
}

/**
 * The patient's recent appointments, orders, lab bookings, payments and membership: the
 * admin lists filtered to this account (`patientUserId`). A list the admin's role can't
 * read comes back empty rather than failing the whole panel.
 */
export async function getPatientActivity(id: string): ReturnType<typeof mock.getPatientActivity> {
  const page = (pageSize: number) => ({ page: 1, pageSize, filters: { patientUserId: id } })
  const quiet = <T,>(p: Promise<Paged<T>>) => p.then((r) => r.rows).catch(() => [] as T[])
  const [appointments, orders, bookings, transactions, members] = await Promise.all([
    // Each list is skipped outright when the role lacks its permission, so no 403 is logged.
    can('appointments.view') ? quiet(listAppointments({ ...page(25), sort: { key: 'scheduledAt', dir: 'desc' } })) : [],
    can('pharmacy.view') ? quiet(listOrders(page(25))) : [],
    can('labs.view') ? quiet(listBookings(page(25))) : [],
    can('payments.view') ? quiet(listTransactions(page(25))) : [],
    can('membership.view') ? quiet(listMembers(page(1))) : [],
  ])
  return { appointments, orders, bookings, transactions, membership: members[0] ?? null }
}

/** Today minus `age` years: the server stores a date of birth, the panel's form asks for an age. */
function dobFromAge(age: number): string {
  const d = new Date()
  const y = d.getFullYear() - Math.max(0, Math.floor(Number(age) || 0))
  return `${y}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(Math.min(d.getDate(), 28)).padStart(2, '0')}`
}

/**
 * POST /admin/patients: name, mobile, email, date of birth (given, or from the age), gender,
 * blood group and city. Conditions and allergies are the patient's to record in the app.
 */
export async function createPatient(input: PatientInput): Promise<PatientDetail> {
  const d = await api.post<Detail>('/admin/patients', {
    name: input.name.trim(),
    mobile: input.mobile,
    email: input.email?.trim() || null,
    dob: input.dob || dobFromAge(input.age),
    gender: String(input.gender).toLowerCase(),
    bloodGroup: input.blood ? input.blood.replace('−', '-') : null,
    city: input.city || null,
  })
  return toDetail(d)
}

/** PATCH /admin/patients/:id: the server lets admins change name, email and city only. */
export async function updatePatient(id: string, input: PatientInput): Promise<PatientDetail> {
  const d = await api.patch<Detail>(`/admin/patients/${encodeURIComponent(id)}`, {
    name: input.name.trim(),
    email: input.email?.trim() || null,
    city: input.city || null,
    ...(input.dob ? { dob: input.dob } : {}),
    ...(input.gender ? { gender: String(input.gender).toLowerCase() } : {}),
    bloodGroup: input.blood ? input.blood.replace('−', '-') : null,
  })
  return toDetail(d)
}

/** POST /admin/patients/:id/mobile: moves sign-in to a new number and signs the patient out everywhere (audited). */
export async function changePatientMobile(id: string, mobile: string, reason: string): Promise<PatientDetail> {
  return toDetail(await api.post<Detail>(`/admin/patients/${encodeURIComponent(id)}/mobile`, { mobile, reason: reason.trim() }))
}

/** Suspend = POST /admin/users/:id/block (signs the patient out); active = /activate. */
export async function setPatientStatus(id: string, status: PatientStatus, reason?: string): Promise<PatientDetail> {
  if (status === 'suspended') await api.post(`/admin/users/${encodeURIComponent(id)}/block`, { reason: reason?.trim() || 'Suspended by an administrator' })
  else if (status === 'active') await api.post(`/admin/users/${encodeURIComponent(id)}/activate`)
  else throw new ApiError('Marking a patient inactive isn’t available. Suspend the account instead.', 501)
  return getPatient(id)
}

/** POST /admin/patients/:id/notify: one message to one patient (inbox + push), audited. */
export async function notifyPatient(id: string, title: string, body = ''): Promise<boolean> {
  const r = await api.post<{ sent: boolean }>(`/admin/patients/${encodeURIComponent(id)}/notify`, { title: title.trim(), body: body.trim() })
  return r.sent
}

/* Family, medical details and addresses, edited by support (audited on the server). */
const P = (id: string) => `/admin/patients/${encodeURIComponent(id)}`
export const addPatientMember = async (id: string, input: PatientMemberInput): Promise<void> => void (await api.post(`${P(id)}/members`, input))
export const updatePatientMember = async (id: string, memberId: string, input: PatientMemberInput): Promise<void> => void (await api.patch(`${P(id)}/members/${encodeURIComponent(memberId)}`, input))
export const removePatientMember = async (id: string, memberId: string): Promise<void> => void (await api.del(`${P(id)}/members/${encodeURIComponent(memberId)}`))
export const updatePatientMedical = async (id: string, memberId: string, input: PatientMedicalInput): Promise<void> => void (await api.put(`${P(id)}/members/${encodeURIComponent(memberId)}/medical`, input))
export const addPatientAddress = async (id: string, input: PatientAddressInput): Promise<void> => void (await api.post(`${P(id)}/addresses`, input))
export const updatePatientAddress = async (id: string, addressId: string, input: PatientAddressInput): Promise<void> => void (await api.patch(`${P(id)}/addresses/${encodeURIComponent(addressId)}`, input))
export const setPatientDefaultAddress = async (id: string, addressId: string): Promise<void> => void (await api.post(`${P(id)}/addresses/${encodeURIComponent(addressId)}/default`))
export const removePatientAddress = async (id: string, addressId: string): Promise<void> => void (await api.del(`${P(id)}/addresses/${encodeURIComponent(addressId)}`))
