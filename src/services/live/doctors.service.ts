import { api } from '@/lib/api/http'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { ConsultMode, Doctor, DoctorStatus, Gender, ListParams, Paged } from '@/types'
import type * as mock from '../mock/doctors.service'
import { listAppointments } from './appointments.service'
import { listPayouts } from './payouts.service'
import type { DoctorUpdate } from '../mock/doctors.service'

/**
 * Admin → Doctors against /admin/doctors. Panel ids are the doctor's account id.
 * The list shows verified doctors only; applicants are in the verification queue.
 *
 * Not on the server (shown empty): bank details here (they are on payouts), and
 * on list rows gender, languages and about (the detail has them).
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
  fees: Record<ConsultMode, number | null>
  commissionPct: number | null
  rating: number
  reviews: number
  consults: number
  status: DoctorStatus | null
  statusReason: string | null
  onDuty: boolean
  verifiedAt: string | null
  createdAt: string
}

interface Detail extends Row {
  profile: { gender: string | null; languages: string[]; about: string | null; commissionPct: number; title: string | null }
}

let specialtyIds: Promise<Map<string, number>> | null = null
/** Specialty name → id, for the specialty filter. */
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

const fee = (n: number | null | undefined) => n ?? 0

function toDoctor(r: Row, detail?: Detail): Doctor {
  const g = detail?.profile.gender
  return {
    id: String(r.id),
    name: r.name ?? `Doctor ${r.id}`,
    qualification: r.qualification ?? '',
    specialty: r.specialty ?? '',
    experience: r.experienceYears ?? 0,
    rating: r.rating,
    reviews: r.reviews,
    languages: detail?.profile.languages ?? [],
    hospital: r.hospital ?? '',
    city: r.city ?? '',
    locality: r.locality ?? '',
    gender: (g ? g.charAt(0).toUpperCase() + g.slice(1) : '') as Gender,
    regNo: r.regNo ?? '',
    council: r.council ?? '',
    mobile: r.mobile ?? '',
    email: r.email ?? '',
    fees: { video: fee(r.fees.video), audio: fee(r.fees.audio), clinic: fee(r.fees.clinic) },
    consults: r.consults,
    // The row has the doctor's own override (null = the default); the detail has the rate in force.
    commissionPct: detail?.profile.commissionPct ?? r.commissionPct ?? 0,
    availableToday: r.onDuty,
    status: r.status ?? 'inactive',
    joinedAt: r.createdAt,
    verifiedAt: r.verifiedAt ?? '',
    bank: { name: '', holder: '', account: '', ifsc: '' },
    about: detail?.profile.about ?? '',
    statusReason: r.statusReason ?? undefined,
  }
}

/** GET /admin/doctors?verificationStatus=approved. Specialty filters by id; specialty, city, fee, commission and status columns can't be sorted on the server. */
export function listDoctors(params: ListParams): Promise<Paged<Doctor>> {
  return pagedList(params, async (p) => {
    const query = listQuery(p, {
      sort: { name: 'name', rating: 'rating', consults: 'consults', experience: 'experience', joinedAt: 'createdAt', specialty: null, city: null, 'fees.video': null, commissionPct: null, status: null },
      filters: { specialty: null, status: 'status', city: 'city' },
    })
    const specialty = p.filters?.specialty
    if (specialty) {
      const id = await specialtyIdOf(specialty)
      if (!id) return { rows: [], total: 0, page: p.page, pageSize: p.pageSize }
      query.specialtyId = id
    }
    return mapPage(await api.get<Paged<Row>>('/admin/doctors', { ...query, verificationStatus: 'approved' }), (r) => toDoctor(r))
  })
}

/** GET /admin/doctors/:id. */
export async function getDoctor(id: string): Promise<Doctor> {
  const d = await api.get<Detail>(`/admin/doctors/${encodeURIComponent(id)}`)
  return toDoctor(d, d)
}

/** No activity endpoint yet: a doctor's recent appointments and payouts. */
/** The doctor's recent appointments with completed and cancelled counts, and recent payouts. */
export async function getDoctorActivity(id: string): ReturnType<typeof mock.getDoctorActivity> {
  const d = await api.get<Detail>(`/admin/doctors/${encodeURIComponent(id)}`)
  if (!d.code) return { appointments: [], completed: 0, cancelled: 0, payouts: [] }
  const filters = { doctor: d.code }
  const quiet = <T,>(p: Promise<Paged<T>>): Promise<Paged<T>> => p.catch(() => ({ rows: [], total: 0, page: 1, pageSize: 1 }))
  const [recent, completed, cancelled, payouts] = await Promise.all([
    quiet(listAppointments({ page: 1, pageSize: 12, filters, sort: { key: 'scheduledAt', dir: 'desc' } })),
    quiet(listAppointments({ page: 1, pageSize: 1, filters: { ...filters, status: 'completed' } })),
    quiet(listAppointments({ page: 1, pageSize: 1, filters: { ...filters, status: 'cancelled' } })),
    quiet(listPayouts({ page: 1, pageSize: 6, filters })),
  ])
  return { appointments: recent.rows, completed: completed.total, cancelled: cancelled.total, payouts: payouts.rows }
}

/** PATCH /admin/doctors/:id: practice details, contact, commission override and fees. */
export async function updateDoctor(id: string, { video, audio, clinic, ...rest }: DoctorUpdate): Promise<Doctor> {
  const fees = video !== undefined || audio !== undefined || clinic !== undefined ? { video, audio, clinic } : undefined
  const body = {
    ...(rest.hospital !== undefined ? { hospital: rest.hospital || null } : {}),
    ...(rest.locality !== undefined ? { locality: rest.locality || null } : {}),
    ...(rest.about !== undefined ? { about: rest.about || null } : {}),
    ...(rest.email !== undefined ? { email: rest.email || null } : {}),
    ...(rest.mobile !== undefined ? { mobile: rest.mobile } : {}),
    ...(rest.commissionPct !== undefined ? { commissionPct: rest.commissionPct === null ? null : Number(rest.commissionPct) } : {}),
    ...(fees ? { fees } : {}),
  }
  const d = await api.patch<Detail>(`/admin/doctors/${encodeURIComponent(id)}`, body)
  return toDoctor(d, d)
}

/**
 * POST /admin/doctors/:id/status. The server needs a reason for anything but
 * active; suspending or deactivating cancels upcoming appointments with refunds.
 */
export async function setDoctorStatus(id: string, status: DoctorStatus, reason?: string): Promise<Doctor> {
  const d = await api.post<Detail>(`/admin/doctors/${encodeURIComponent(id)}/status`, { status, ...(status === 'active' ? {} : { reason: reason?.trim() || 'Changed by an administrator' }) })
  return toDoctor(d, d)
}
