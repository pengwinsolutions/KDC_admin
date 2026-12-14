import type { ListParams, Paged, Patient, PatientBulkResult, PatientAddressInput, PatientDetail, PatientDocument, PatientMedicalInput, PatientMemberInput, PatientNote, PatientStats, PatientStatus, PatientTimelineEntry } from '@/types'
import { DAY, nowIso, nowMs } from '@/lib/clock'
import { downloadCsv } from '@/lib/csv'
import { actorName, ApiError, audit, byId, commit, db, nextId, query, respond } from './core'

/* Demo data for Admin → Patients. Computed fields (lifetime value, plan, last activity)
   come from the other demo collections, like the server's grouped queries. */

/** 9876543210 → 98•••••210. */
const maskMobile = (m: string) => {
  const d = m.replace(/\D/g, '').slice(-10)
  return d.length > 5 ? `${d.slice(0, 2)}${'•'.repeat(d.length - 5)}${d.slice(-3)}` : m ? '•••' : ''
}
/** ravi@gmail.com → r•••@gmail.com. */
const maskEmail = (e: string) => {
  const at = e.lastIndexOf('@')
  return !e ? '' : at < 1 ? '•••' : `${e.charAt(0)}•••${e.slice(at)}`
}

const PAID: Record<string, number> = { paid: 1 }

/** Patients with what the server computes per row. */
function enriched(): Patient[] {
  const d = db()
  const ltv = new Map<string, number>()
  for (const t of d.transactions) if (PAID[t.status]) ltv.set(t.patientId, (ltv.get(t.patientId) ?? 0) + t.amount)
  const plan = new Map<string, string>()
  for (const m of d.members) if (m.status === 'active' || m.status === 'expiring') plan.set(m.patientId, m.planName)
  const orders = new Map<string, number>()
  for (const o of d.orders) orders.set(o.patientId, (orders.get(o.patientId) ?? 0) + 1)
  const bookings = new Map<string, number>()
  for (const b of d.bookings) bookings.set(b.patientId, (bookings.get(b.patientId) ?? 0) + 1)
  return d.patients.map((p) => ({
    ...p,
    code: p.code ?? p.id,
    lifetimeValue: ltv.get(p.id) ?? 0,
    memberPlan: plan.get(p.id) ?? null,
    isMember: plan.has(p.id) || p.isMember,
    lastActivityAt: p.lastActiveAt,
    lastLoginAt: p.lastActiveAt,
    familyCount: p.family.length,
    orderCount: orders.get(p.id) ?? 0,
    labBookingCount: bookings.get(p.id) ?? 0,
    profileCompleted: true,
  }))
}

const day = (iso: string) => iso.slice(0, 10)

function filtered(params: ListParams) {
  return query(enriched(), params, {
    search: ['name', 'id', 'mobile', 'email', 'city'],
    filter: {
      membership: (r, v) => (v === 'member') === r.isMember,
      registeredFrom: (r, v) => day(r.registeredAt) >= v,
      registeredTo: (r, v) => day(r.registeredAt) <= v,
      ageMin: (r, v) => r.age >= Number(v),
      ageMax: (r, v) => r.age <= Number(v),
      lastActiveBefore: (r, v) => day(r.lastActiveAt) < v,
      view: () => true,
    },
  })
}

/** GET /admin/patients (contacts masked). */
export const listPatients = (params: ListParams) =>
  respond<Paged<Patient>>(() => {
    const page = filtered(params)
    return { ...page, rows: page.rows.map((p) => ({ ...p, mobile: maskMobile(p.mobile), email: maskEmail(p.email), contactMasked: true })) }
  })

/** GET /admin/patients/stats */
export const getPatientStats = () =>
  respond<PatientStats>(() => {
    const rows = enriched()
    const now = new Date(nowMs())
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString()
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString()
    const since30 = new Date(nowMs() - 30 * DAY).toISOString()
    return {
      total: rows.length,
      newThisMonth: rows.filter((p) => p.registeredAt >= monthStart).length,
      newLastMonth: rows.filter((p) => p.registeredAt >= lastMonthStart && p.registeredAt < monthStart).length,
      active30d: rows.filter((p) => p.lastActiveAt >= since30).length,
      members: rows.filter((p) => p.isMember).length,
      suspended: rows.filter((p) => p.status === 'suspended').length,
    }
  })

/** POST /admin/patients/:id/reveal-contact */
export const revealPatientContact = (id: string) =>
  respond<{ mobile: string; email: string }>(() => {
    const p = byId(db().patients, id)
    audit('Revealed contact details', id)
    return { mobile: p.mobile, email: p.email }
  })

/** GET /admin/patients/export: the demo builds the same CSV in the browser and records the export. */
export const exportPatients = (params: ListParams) =>
  respond<{ rows: number; name: string }>(() => {
    const rows = filtered({ ...params, page: 1, pageSize: 20_000 }).rows
    const name = `kdc-patients-${day(nowIso())}.csv`
    downloadCsv(
      name,
      ['Patient code', 'Name', 'Mobile', 'Email', 'City', 'Gender', 'Age', 'Status', 'KDC+ Plus plan', 'Completed consultations', 'Lifetime value (INR)', 'Registered', 'Last activity'],
      rows.map((p) => [p.code ?? p.id, p.name, p.mobile, p.email, p.city, p.gender, p.age, p.status, p.memberPlan ?? '', p.consults, p.lifetimeValue ?? 0, p.registeredAt, p.lastActiveAt]),
    )
    audit(`Exported ${rows.length} patients`, 'patients')
    return { rows: rows.length, name }
  })

/** POST /admin/patients/bulk */
export const bulkPatients = (ids: string[], action: 'suspend' | 'reactivate', reason?: string) =>
  respond<PatientBulkResult>(() => {
    const d = db()
    const out: PatientBulkResult = { done: [], failed: [] }
    for (const id of ids) {
      const p = d.patients.find((x) => x.id === id)
      if (!p) out.failed.push({ id, message: 'Not a patient account' })
      else if (action === 'suspend' && p.status === 'suspended') out.failed.push({ id, message: 'Already suspended' })
      else if (action === 'reactivate' && p.status !== 'suspended') out.failed.push({ id, message: 'Not suspended' })
      else {
        p.status = action === 'suspend' ? 'suspended' : 'active'
        p.suspendReason = action === 'suspend' ? reason : undefined
        audit(action === 'suspend' ? 'Suspended patient' : 'Reactivated patient', id)
        out.done.push(id)
      }
    }
    commit('patients')
    return out
  })

/** A stable small number from an id, for generated demo details. */
const seedOf = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

function detailOf(id: string): PatientDetail {
  const p = enriched().find((x) => x.id === id)
  if (!p) throw new ApiError('Record not found.', 404)
  const s = seedOf(id)
  const member = db().members.find((m) => m.patientId === id) ?? null
  return {
    ...p,
    medical: [
      { name: p.name, relation: 'Self', isSelf: true, age: p.age, gender: p.gender, blood: p.blood, heightCm: 150 + (s % 35), weightKg: 50 + (s % 40), allergies: p.allergies, conditions: p.conditions, medications: p.conditions.length ? ['Metformin 500 mg'].slice(0, s % 2) : [], surgeries: [], emergencyContact: p.family[0] ? { name: p.family[0].name, relation: p.family[0].relation, mobile: p.mobile } : null },
      ...p.family.map((f) => ({ name: f.name, relation: f.relation, isSelf: false, age: f.age, gender: f.gender, blood: f.blood, heightCm: null, weightKg: null, allergies: [], conditions: [], medications: [], surgeries: [], emergencyContact: null })),
    ],
    addresses: [
      { id: `${id}-a1`, label: 'home', line: `Flat ${100 + (s % 400)}, ${['Lakeview Residency', 'Green Park Apartments', 'Sai Towers'][s % 3]}`, area: ['Banjara Hills', 'Madhapur', 'Kukatpally'][s % 3], city: p.city, pincode: `5000${String(10 + (s % 80)).padStart(2, '0')}`, phone: p.mobile, isDefault: true },
      ...(s % 2 ? [{ id: `${id}-a2`, label: 'office', line: `Plot ${s % 90}, HITEC City`, area: 'Madhapur', city: p.city, pincode: '500081', phone: p.mobile, isDefault: false }] : []),
    ],
    consentAt: p.registeredAt,
    documentCount: documentsOf(p).length,
    noteCount: notesOf(id).length,
    membership: member ? { code: member.id, plan: member.planName, status: member.status, startedAt: member.startedAt, renewsAt: member.renewsAt, autoRenew: member.autoRenew } : null,
    access: { lastLoginAt: p.lastActiveAt, devices: 1 + (s % 2), activeSessions: p.status === 'suspended' ? 0 : 1, lastIp: `49.37.${s % 255}.${(s >> 8) % 255}`, lastSeenAt: p.lastActiveAt, lastDevice: s % 3 ? 'android · 14 · app 2.4.0' : 'ios · 17.5 · app 2.4.0' },
  }
}

/** GET /admin/patients/:id */
export const getPatient = (id: string) => respond<PatientDetail>(() => detailOf(id))

/** GET /admin/patients/:id/timeline: the demo's audit entries for this patient plus generated lifecycle events. */
export const getPatientTimeline = (id: string, page: number, includeViews: boolean) =>
  respond<Paged<PatientTimelineEntry>>(() => {
    const p = byId(db().patients, id)
    const member = db().members.find((m) => m.patientId === id)
    const entries: PatientTimelineEntry[] = db()
      .audit.filter((a) => a.entity === id && (includeViews || !/viewed/i.test(a.action)))
      .map((a) => ({ id: a.id, source: 'audit', action: a.action, label: a.action, at: a.at, actor: { name: a.actor, type: 'admin' }, ip: '10.0.0.12', changes: null }))
    entries.push({ id: `${id}-login`, source: 'audit', action: 'auth.login', label: 'Signed in', at: p.lastActiveAt, actor: { name: p.name, type: 'patient' }, ip: '49.37.12.88', changes: { device: 'android · app 2.4.0' } })
    if (member) entries.push({ id: `${id}-member`, source: 'lifecycle', action: 'membership.bought', label: `KDC+ Plus bought (${member.planName})`, at: member.startedAt, actor: { name: p.name, type: 'patient' }, ip: null, changes: { code: member.id, plan: member.planName, total: member.pricePaid, renewsAt: member.renewsAt } })
    if (p.status === 'suspended') entries.push({ id: `${id}-blocked`, source: 'audit', action: 'user.blocked', label: 'Suspended', at: p.lastActiveAt, actor: { name: 'Ops team', type: 'admin' }, ip: '10.0.0.12', changes: { reason: p.suspendReason ?? 'Suspended by an administrator', previousStatus: 'active' } })
    entries.push({ id: `${id}-registered`, source: 'lifecycle', action: 'patient.registered', label: 'Signed up in the app', at: p.registeredAt, actor: { name: p.name, type: 'patient' }, ip: null, changes: null })
    entries.sort((a, b) => b.at.localeCompare(a.at))
    const size = 25
    return { rows: entries.slice((page - 1) * size, page * size), total: entries.length, page, pageSize: size }
  })

/* Notes: kept in this browser (demo only). */
const NOTES_KEY = 'kdc-admin-patient-notes'
let notesCache: Record<string, PatientNote[]> | null = null
function allNotes(): Record<string, PatientNote[]> {
  if (notesCache) return notesCache
  try {
    notesCache = JSON.parse(localStorage.getItem(NOTES_KEY) ?? '{}') as Record<string, PatientNote[]>
  } catch {
    notesCache = {}
  }
  return notesCache
}
function saveNotes() {
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(allNotes()))
  } catch {
    // Storage blocked: notes last for this session.
  }
}
function notesOf(id: string): PatientNote[] {
  const all = allNotes()
  if (!all[id]) {
    const p = db().patients.find((x) => x.id === id)
    all[id] = p && (p.allergies.length || p.conditions.length)
      ? [{ id: `${id}-n1`, body: p.allergies.length ? `Allergic to ${p.allergies.join(', ')}: confirm before any prescription.` : `Ongoing care for ${p.conditions.join(', ')}. Prefers morning calls.`, pinned: true, author: 'Neha Bhatia', createdAt: p.registeredAt }]
      : []
  }
  return [...all[id]].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt.localeCompare(a.createdAt))
}

/** GET /admin/patients/:id/notes */
export const listPatientNotes = (id: string) => respond<PatientNote[]>(() => notesOf(id))

/** POST /admin/patients/:id/notes */
export const addPatientNote = (id: string, body: string, pinned = false) =>
  respond<PatientNote>(() => {
    const text = body.trim()
    if (!text) throw new ApiError('Write a note first.', 422, { body: ['body must not be empty'] })
    if (text.length > 2000) throw new ApiError('Notes are limited to 2,000 characters.', 422, { body: ['body must be at most 2000 characters'] })
    notesOf(id)
    const note: PatientNote = { id: `${id}-n${Date.now()}`, body: text, pinned, author: actorName(), createdAt: nowIso() }
    allNotes()[id].unshift(note)
    saveNotes()
    audit('Added an internal note', id)
    return note
  })

/** PATCH /admin/patients/:id/notes/:noteId */
export const setPatientNotePinned = (id: string, noteId: string, pinned: boolean) =>
  respond<PatientNote>(() => {
    notesOf(id)
    const note = allNotes()[id].find((n) => n.id === noteId)
    if (!note) throw new ApiError('Note not found.', 404)
    note.pinned = pinned
    saveNotes()
    audit(pinned ? 'Pinned a note' : 'Unpinned a note', id)
    return note
  })

function documentsOf(p: Patient): PatientDocument[] {
  const s = seedOf(p.id)
  const titles = ['CBC report', 'Lipid profile', 'Prescription — Dr. Ananya Rao', 'Chest X-ray']
  return Array.from({ length: s % 4 }, (_, i) => ({
    id: `${p.id}-d${i}`,
    title: titles[(s + i) % titles.length],
    kind: titles[(s + i) % titles.length].startsWith('Prescription') ? 'prescription' : 'report',
    memberName: p.name,
    fileId: `${p.id}-f${i}`,
    fileName: `${titles[(s + i) % titles.length].toLowerCase().replace(/\W+/g, '-')}.pdf`,
    mime: 'application/pdf',
    sizeBytes: 80_000 + ((s >> i) % 400_000),
    createdAt: new Date(nowMs() - ((s >> (i + 2)) % 300) * DAY).toISOString(),
  }))
}

/** GET /admin/patients/:id/documents */
export const listPatientDocuments = (id: string) => respond<PatientDocument[]>(() => documentsOf(byId(db().patients, id)))

/** GET /files/:id/content: no files in the demo. */
export const openPatientDocument = (doc: PatientDocument) => respond<void>(() => {
  throw new ApiError(`“${doc.title}” is sample data: documents open in live mode only.`, 501)
})

/** GET /v1/patients/:id/activity */
export const getPatientActivity = (id: string) =>
  respond(() => {
    const d = db()
    return {
      appointments: d.appointments.filter((a) => a.patientId === id).slice(0, 25),
      orders: d.orders.filter((o) => o.patientId === id).slice(0, 25),
      bookings: d.bookings.filter((b) => b.patientId === id).slice(0, 25),
      transactions: d.transactions.filter((t) => t.patientId === id).slice(0, 25),
      membership: d.members.find((m) => m.patientId === id) ?? null,
    }
  })

export interface PatientInput {
  name: string
  age: number
  /** YYYY-MM-DD; the age is derived from it when given. */
  dob?: string
  gender: Patient['gender']
  blood: string
  mobile: string
  email: string
  city: string
  conditions?: string
  allergies?: string
}

const list = (s?: string) => (s ?? '').split(',').map((x) => x.trim()).filter(Boolean)
const ageFrom = (dob: string) => Math.max(0, Math.floor((nowMs() - Date.parse(dob)) / (365.25 * DAY)))

/** POST /v1/patients */
export const createPatient = (input: PatientInput) =>
  respond(() => {
    const d = db()
    if (d.patients.some((p) => p.mobile.replace(/\D/g, '').slice(-10) === input.mobile.replace(/\D/g, '').slice(-10))) {
      throw new ApiError('A patient with this mobile or email already exists', 409, { mobile: ['A patient with this mobile already exists'] })
    }
    const row: Patient = {
      name: input.name, age: input.dob ? ageFrom(input.dob) : Number(input.age), gender: input.gender, blood: input.blood, mobile: input.mobile, email: input.email, city: input.city,
      id: `KDC-PT-${nextId('', d.patients).padStart(7, '0')}`, conditions: list(input.conditions), allergies: list(input.allergies), family: [],
      registeredAt: nowIso(), lastActiveAt: nowIso(), consults: 0, status: 'active', isMember: false,
    }
    d.patients.unshift(row)
    commit('patients')
    audit('Created patient', row.id)
    return detailOf(row.id)
  })

/** PATCH /v1/patients/:id: name, email, city and the account holder's date of birth, gender and blood group. */
export const updatePatient = (id: string, input: PatientInput) =>
  respond(() => {
    const row = byId(db().patients, id)
    Object.assign(row, { name: input.name, email: input.email, city: input.city, blood: input.blood, ...(input.gender ? { gender: input.gender } : {}), ...(input.dob ? { age: ageFrom(input.dob) } : {}) })
    commit('patients')
    audit('Updated patient', id)
    return detailOf(id)
  })

/** POST /admin/patients/:id/mobile: like the server, refuses the same number or one another patient uses. */
export const changePatientMobile = (id: string, mobile: string, reason: string) =>
  respond(() => {
    const row = byId(db().patients, id)
    if (row.mobile === mobile) throw new ApiError('This is already the patient’s mobile number', 422, { mobile: ['This is already the patient’s mobile number'] })
    if (db().patients.some((x) => x.id !== id && x.mobile === mobile)) throw new ApiError('This mobile number is already used by another patient', 409)
    row.mobile = mobile
    commit('patients')
    audit(`Changed mobile number (${reason.trim()})`, id)
    return detailOf(id)
  })

/** POST /v1/patients/:id/status */
export const setPatientStatus = (id: string, status: PatientStatus, reason?: string) =>
  respond(() => {
    const row = byId(db().patients, id)
    row.status = status
    row.suspendReason = status === 'suspended' ? reason : undefined
    commit('patients')
    audit(status === 'suspended' ? 'Suspended patient' : 'Reactivated patient', id)
    return detailOf(id)
  })

/** POST /v1/patients/:id/notify */
export const notifyPatient = (id: string, title: string, body = '') =>
  respond(() => {
    audit(`Sent message "${title}"${body ? ` (${body.length} characters)` : ''}`, id)
    return true
  })

// Demo: family, medical and address edits are accepted but not kept (the demo patient is generated).
const accepted = (): Promise<void> => respond(() => undefined)
export const addPatientMember = (_id: string, _input: PatientMemberInput) => accepted()
export const updatePatientMember = (_id: string, _memberId: string, _input: PatientMemberInput) => accepted()
export const removePatientMember = (_id: string, _memberId: string) => accepted()
export const updatePatientMedical = (_id: string, _memberId: string, _input: PatientMedicalInput) => accepted()
export const addPatientAddress = (_id: string, _input: PatientAddressInput) => accepted()
export const updatePatientAddress = (_id: string, _addressId: string, _input: PatientAddressInput) => accepted()
export const setPatientDefaultAddress = (_id: string, _addressId: string) => accepted()
export const removePatientAddress = (_id: string, _addressId: string) => accepted()
