import type { ApplicationStatus, CouncilCheck, Doctor, DoctorApplication, DocumentState, ListParams } from '@/types'
import { nowIso } from '@/lib/clock'
import { CITIES } from '@/mock-data'
import { ApiError, actorName, audit, byId, commit, db, nextId, query, respond } from './core'

const QUEUE: ApplicationStatus[] = ['submitted', 'in_review', 'docs_requested']

/** Every check that must pass before an application can be approved. */
export function outstandingChecks(a: DoctorApplication): string[] {
  const out: string[] = []
  for (const d of a.documents) if (d.required && d.state !== 'verified') out.push(`${d.label} is ${d.state}`)
  for (const q of a.qualifications) if (q.state !== 'verified') out.push(`${q.degree} is ${q.state}`)
  if (!a.qualifications.length) out.push('No qualifications listed')
  if (a.councilCheck !== 'matched') out.push(a.councilCheck === 'mismatch' ? 'Council register mismatch' : 'Council register not checked')
  return out
}

function refreshStatus(a: DoctorApplication) {
  if (a.status === 'approved' || a.status === 'rejected') return
  if (outstandingChecks(a).length === 0) a.status = 'ready'
  else if (a.status === 'ready' || a.status === 'submitted') a.status = 'in_review'
}

const search = { search: ['name', 'id', 'regNo', 'email', 'specialty', 'city'] as (keyof DoctorApplication & string)[] }

/** GET /v1/verification/applications?stage=queue */
export const listQueue = (params: ListParams) =>
  respond(() => query(db().applications.filter((a) => QUEUE.includes(a.status)), params, {
    ...search,
    filter: {
      sla: (r, v) => (v === 'breached' ? r.slaDueAt < nowIso() : r.slaDueAt >= nowIso()),
      assigned: (r, v) => (v === 'yes') === Boolean(r.reviewer),
    },
  }))

/** GET /v1/verification/stats */
export const getQueueStats = () =>
  respond(() => {
    const apps = db().applications
    const queue = apps.filter((a) => QUEUE.includes(a.status))
    return {
      inQueue: queue.length,
      breached: queue.filter((a) => a.slaDueAt < nowIso()).length,
      docsRequested: apps.filter((a) => a.status === 'docs_requested').length,
      ready: apps.filter((a) => a.status === 'ready').length,
      unassigned: queue.filter((a) => !a.reviewer).length,
    }
  })

/** GET /v1/verification/applications?stage=decision */
export const listDecisions = (params: ListParams) =>
  respond(() => query(db().applications.filter((a) => ['ready', 'approved', 'rejected'].includes(a.status)), params, search))

/** GET /v1/verification/applications/:id */
export const getApplication = (id: string) => respond(() => byId(db().applications, id))

function mutate(id: string, action: string, fn: (a: DoctorApplication) => void) {
  return respond(() => {
    const row = byId(db().applications, id)
    if (row.status === 'approved' || row.status === 'rejected') throw new ApiError('This application has already been decided.', 409)
    fn(row)
    refreshStatus(row)
    commit('applications')
    audit(action, id)
    return row
  })
}

/** POST /v1/verification/applications/:id/assign */
export const assignReviewer = (id: string, reviewer: string) =>
  mutate(id, `Assigned reviewer ${reviewer}`, (a) => {
    a.reviewer = reviewer
    if (a.status === 'submitted') a.status = 'in_review'
  })

/** PATCH /v1/verification/applications/:id/documents/:docId */
export const reviewDocument = (id: string, docId: string, state: DocumentState, note?: string) =>
  mutate(id, `Marked document ${state}`, (a) => {
    const doc = byId(a.documents, docId)
    doc.state = state
    doc.note = state === 'rejected' ? note : undefined
    if (a.status === 'submitted') a.status = 'in_review'
  })

/** PATCH /v1/verification/applications/:id/qualifications/:qualificationId */
export const reviewQualification = (id: string, qualificationId: string, state: DocumentState, note?: string) =>
  mutate(id, `Marked qualification ${state}`, (a) => {
    const q = byId(a.qualifications, qualificationId)
    q.state = state
    q.note = state === 'rejected' ? note : undefined
    if (a.status === 'submitted') a.status = 'in_review'
  })

/** POST /v1/verification/applications/:id/council-check */
export const runCouncilCheck = (id: string) =>
  mutate(id, 'Ran council register check', (a) => {
    // Deterministic stand-in for the council lookup: a registration ending in 7 does not match.
    const result: CouncilCheck = a.regNo.endsWith('7') ? 'mismatch' : 'matched'
    a.councilCheck = result
    if (a.status === 'submitted') a.status = 'in_review'
  })

/** POST /v1/verification/applications/:id/request-documents */
export const requestDocuments = (id: string, message: string) =>
  mutate(id, `Requested documents: ${message}`, (a) => {
    a.status = 'docs_requested'
    a.requestMessage = message
  })

/** The councils the invite form offers (live: GET /public/councils). */
export const listCouncilOptions = () => respond<string[]>(() => [...new Set(CITIES.map((c) => c.council as string))])

/** POST /v1/doctor-invitations */
export const inviteDoctor = (input: { name: string; email: string; mobile: string; specialty: string; city: string; regNo: string; council: string }) =>
  respond(() => {
    const d = db()
    const now = new Date(nowIso())
    const row: DoctorApplication = {
      ...input, id: nextId('KDC-VR-', d.applications), name: input.name.startsWith('Dr.') ? input.name : `Dr. ${input.name}`, gender: 'Male', qualification: 'Awaiting upload', experience: 0, locality: input.city,
      hospital: 'Awaiting upload', languages: ['English'], fees: { video: 500, audio: 350, clinic: 700 }, submittedAt: now.toISOString(), slaDueAt: new Date(now.getTime() + 172_800_000).toISOString(), status: 'submitted',
      documents: [['doc1', 'Medical registration'], ['doc2', 'Qualification certificate'], ['doc3', 'Profile photograph'], ['doc4', 'Government photo ID']].map(([id, label]) => ({ id, label, file: '', size: '', state: 'missing' as const, required: true })),
      qualifications: [{ id: 'q1', degree: 'MBBS', org: 'Awaiting upload', years: '—', state: 'pending' }], councilCheck: 'not_run',
    }
    d.applications.unshift(row)
    commit('applications')
    audit('Invited doctor', row.id)
    return row
  })

export interface DecisionInput {
  outcome: 'approved' | 'rejected'
  reason: string
  note?: string
}

/** POST /v1/verification/applications/:id/decision */
export const decideApplication = (id: string, input: DecisionInput) =>
  respond(() => {
    const d = db()
    const app = byId(d.applications, id)
    if (app.status === 'approved' || app.status === 'rejected') throw new ApiError('This application has already been decided.', 409)
    if (input.outcome === 'approved') {
      const missing = outstandingChecks(app)
      if (missing.length) throw new ApiError(`Cannot approve: ${missing[0]}.`, 422)
      const doctorId = nextId('KDC-DR-', d.doctors)
      const doctor: Doctor = {
        id: doctorId, name: app.name, qualification: app.qualification, specialty: app.specialty, experience: app.experience, rating: 0, reviews: 0, languages: app.languages, hospital: app.hospital, city: app.city, locality: app.locality,
        gender: app.gender, regNo: app.regNo, council: app.council, mobile: app.mobile, email: app.email, fees: app.fees, consults: 0, commissionPct: d.settings.defaultCommission, availableToday: false, status: 'active',
        joinedAt: nowIso(), verifiedAt: nowIso(), bank: { name: 'Awaiting details', holder: app.name, account: '—', ifsc: '—' }, about: `${app.specialty} with ${app.experience} years of clinical experience, consulting in ${app.city}.`,
      }
      d.doctors.unshift(doctor)
      app.linkedDoctorId = doctorId
      commit('doctors')
    }
    app.status = input.outcome
    app.decision = { ...input, by: actorName(), at: nowIso() }
    d.notifications.unshift({ id: nextId('KDC-NT-', d.notifications), category: 'Verification', title: `Application ${input.outcome}`, body: `${app.name} (${app.id}) was ${input.outcome}.`, at: nowIso(), unread: true, href: '/doctors/approvals' })
    commit('applications', 'notifications')
    audit(input.outcome === 'approved' ? 'Approved doctor application' : 'Rejected doctor application', id)
    return app
  })
