import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { FamilyMember, Gender, ListParams, Paged, Patient, PatientStatus } from '@/types'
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
 * Not on the server (shown empty): consults count, membership on list rows, and
 * conditions/allergies on list rows (the detail has them).
 */

type UserStatus = 'pending' | 'active' | 'blocked' | 'deactivated'

interface Row {
  id: number
  code: string | null
  name: string | null
  mobile: string | null
  email: string | null
  city: string | null
  gender: string | null
  age: number | null
  bloodGroup: string | null
  status: UserStatus
  blockReason: string | null
  lastLoginAt: string | null
  createdAt: string
}

interface Detail extends Row {
  members: {
    isSelf: boolean
    name: string
    relation: string
    age: number
    gender: string
    bloodGroup: string | null
    medical: { allergies: string[]; conditions: string[] }
  }[]
}

const STATUS: Record<UserStatus, PatientStatus> = { pending: 'active', active: 'active', blocked: 'suspended', deactivated: 'inactive' }
const STATUS_QUERY: Record<PatientStatus, UserStatus> = { active: 'active', suspended: 'blocked', inactive: 'deactivated' }

/** "male" → "Male". "other" has no panel value and is shown as written. */
const gender = (g: string | null) => (g ? (g.charAt(0).toUpperCase() + g.slice(1)) as Gender : ('' as Gender))
const blood = (b: string | null) => (b ?? '').replace('-', '−')

function toPatient(r: Row, detail?: Detail): Patient {
  const self = detail?.members.find((m) => m.isSelf)
  const family: FamilyMember[] = (detail?.members ?? [])
    .filter((m) => !m.isSelf)
    .map((m) => ({ name: m.name, relation: m.relation.charAt(0).toUpperCase() + m.relation.slice(1), age: m.age, gender: gender(m.gender), blood: blood(m.bloodGroup) }))
  return {
    id: String(r.id),
    name: r.name ?? r.mobile ?? `Patient ${r.id}`,
    age: r.age ?? 0,
    gender: gender(r.gender),
    blood: blood(r.bloodGroup),
    mobile: r.mobile ?? '',
    email: r.email ?? '',
    city: r.city ?? '',
    conditions: self?.medical.conditions ?? [],
    allergies: self?.medical.allergies ?? [],
    family,
    registeredAt: r.createdAt,
    lastActiveAt: r.lastLoginAt ?? r.createdAt,
    consults: 0,
    status: STATUS[r.status],
    isMember: false,
    suspendReason: r.blockReason ?? undefined,
  }
}

/** GET /admin/patients. Gender and membership filters aren't supported by the server and are ignored. */
export function listPatients(params: ListParams): Promise<Paged<Patient>> {
  return pagedList(params, async (p) =>
    mapPage(
      await api.get<Paged<Row>>(
        '/admin/patients',
        listQuery(p, {
          sort: { name: 'name', lastActiveAt: 'lastLoginAt', registeredAt: 'createdAt', city: null, age: null, consults: null, status: null },
          filters: { status: (v) => ({ status: STATUS_QUERY[v as PatientStatus] }), city: 'city', gender: null, membership: null },
        }),
      ),
      (r) => toPatient(r),
    ),
  )
}

/** GET /admin/patients/:id (each view is audited by the server). Membership is looked up separately when the admin may see it. */
export async function getPatient(id: string): Promise<Patient> {
  const d = await api.get<Detail>(`/admin/patients/${encodeURIComponent(id)}`)
  const patient = toPatient(d, d)
  if (d.code) {
    const members = await api.get<Paged<{ patientCode?: string; status: string }>>('/admin/members', { q: d.code, limit: 5 }).catch(() => null)
    patient.isMember = Boolean(members?.rows.some((m) => (m.patientCode ?? d.code) === d.code && (m.status === 'active' || m.status === 'expiring')))
  }
  return patient
}

/** No activity endpoint yet: appointments, orders, lab bookings and payments per patient. */
/**
 * The patient's recent appointments, orders, lab bookings, payments and membership: the
 * admin lists filtered to this account (`patientUserId`). A list the admin's role can't
 * read comes back empty rather than failing the whole panel.
 */
export async function getPatientActivity(id: string): ReturnType<typeof mock.getPatientActivity> {
  const page = (pageSize: number) => ({ page: 1, pageSize, filters: { patientUserId: id } })
  const quiet = <T,>(p: Promise<Paged<T>>) => p.then((r) => r.rows).catch(() => [] as T[])
  const [appointments, orders, bookings, transactions, members] = await Promise.all([
    quiet(listAppointments({ ...page(12), sort: { key: 'scheduledAt', dir: 'desc' } })),
    quiet(listOrders(page(8))),
    quiet(listBookings(page(8))),
    quiet(listTransactions(page(12))),
    quiet(listMembers(page(1))),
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
 * POST /admin/patients: name, mobile, email, date of birth (from the age), gender,
 * blood group and city. Conditions and allergies are the patient's to record in the app.
 */
export async function createPatient(input: PatientInput): Promise<Patient> {
  const d = await api.post<Detail>('/admin/patients', {
    name: input.name.trim(),
    mobile: input.mobile,
    email: input.email?.trim() || null,
    dob: dobFromAge(input.age),
    gender: String(input.gender).toLowerCase(),
    bloodGroup: input.blood ? input.blood.replace('−', '-') : null,
    city: input.city || null,
  })
  return toPatient(d, d)
}

/** PATCH /admin/patients/:id: the server lets admins change name, email and city only. */
export async function updatePatient(id: string, input: PatientInput): Promise<Patient> {
  const d = await api.patch<Detail>(`/admin/patients/${encodeURIComponent(id)}`, { name: input.name.trim(), email: input.email?.trim() || null, city: input.city || null })
  return toPatient(d, d)
}

/** Suspend = POST /admin/users/:id/block (signs the patient out); active = /activate. */
export async function setPatientStatus(id: string, status: PatientStatus, reason?: string): Promise<Patient> {
  if (status === 'suspended') await api.post(`/admin/users/${encodeURIComponent(id)}/block`, { reason: reason?.trim() || 'Suspended by an administrator' })
  else if (status === 'active') await api.post(`/admin/users/${encodeURIComponent(id)}/activate`)
  else throw new ApiError('Marking a patient inactive isn’t available. Suspend the account instead.', 501)
  return getPatient(id)
}

/** No single-patient message endpoint; campaigns reach patients who opted in. */
export function notifyPatient(): Promise<boolean> {
  return Promise.reject(new ApiError('Sending a message to one patient isn’t available yet. Use a campaign instead.', 501))
}
