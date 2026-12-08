/**
 * Pharmacy Wave 3 (docs/pharmacy-wave3-api.md), admin console: a partner's store settings
 * (hours, holidays, service pincodes, pause), compliance documents and legal change
 * requests (the KDC+ review queues), medicine availability, the H1 / X registers, the
 * activity log, and assignment with the store rules (`assign-options`, override).
 * Live only: the demo has none of it (screens show NeedsServer).
 *
 * Permissions (the server enforces them): read → pharmacy.view; settings edits, pause,
 * assignment → pharmacy.edit; verify / reject documents and change requests → pharmacy.approve.
 */
import { api } from '@/lib/api/http'
import type { Paged } from '@/types'
import { listMedicineRequests } from './medicine-requests.service'
import { listPharmaciesInReview, toOrder, type AdminPharmacyOrder, type OrderRow } from './live/pharmacy.service'

type Raw = Record<string, unknown>
const enc = encodeURIComponent
const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {})
const str = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v))
const num = (v: unknown): number | null => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v))
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const P = (code: string) => `/admin/pharmacies/${enc(code)}`

const paged = <T>(p: unknown, fn: (r: Raw) => T): Paged<T> => {
  const o = obj(p)
  const rows = arr(o.rows).map((r) => fn(obj(r)))
  return { rows, total: num(o.total) ?? rows.length, page: num(o.page) ?? 1, pageSize: num(o.pageSize) ?? rows.length }
}

/* ---------------------------------------------------------------- store status and profile */

export interface TimeRange {
  opens: string
  closes: string
}

export interface StoreStatus {
  /** Taking orders right now: active, not paused, not on hold, within its hours. */
  openNow: boolean
  withinHours: boolean
  hoursConfigured: boolean
  holidayToday: { date: string; reason: string | null } | null
  /** Today's ranges (null: no hours set, always open). */
  today: TimeRange[] | null
  nextOpensAt: string | null
  acceptingOrders: boolean
  pause: { until: string | null; reason: string | null } | null
  complianceHold: { since: string | null; reason: string | null } | null
}

const toRanges = (v: unknown): TimeRange[] => arr(v).map((x) => ({ opens: String(obj(x).opens ?? ''), closes: String(obj(x).closes ?? '') }))

export const toStoreStatus = (v: unknown): StoreStatus => {
  const s = obj(v)
  const h = s.holidayToday ? obj(s.holidayToday) : null
  const pause = s.pause ? obj(s.pause) : null
  const hold = s.complianceHold ? obj(s.complianceHold) : null
  return {
    openNow: Boolean(s.openNow),
    withinHours: Boolean(s.withinHours),
    hoursConfigured: Boolean(s.hoursConfigured),
    holidayToday: h ? { date: String(h.date ?? ''), reason: str(h.reason) } : null,
    today: s.today === null || s.today === undefined ? null : toRanges(s.today),
    nextOpensAt: str(s.nextOpensAt),
    acceptingOrders: s.acceptingOrders !== false,
    pause: pause ? { until: str(pause.until), reason: str(pause.reason) } : null,
    complianceHold: hold ? { since: str(hold.since), reason: str(hold.reason) } : null,
  }
}

export interface StoreAddress {
  addressLine: string | null
  locality: string | null
  city: string | null
  pincode: string | null
  state: string | null
}

export type ChangeField = 'licence_no' | 'gstin' | 'pharmacist' | 'address' | 'legal_name'
export type ChangeStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn'

export interface ChangeRequest {
  id: number
  field: ChangeField
  label: string
  oldValue: Record<string, string | null>
  newValue: Record<string, string | null>
  documentFileId: number | null
  note: string | null
  status: ChangeStatus
  requestedBy: { id: number | null; name: string } | null
  decidedBy: string | null
  decidedAt: string | null
  decisionNote: string | null
  createdAt: string
  pharmacy: { code: string; name: string } | null
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const valueMap = (v: unknown): Record<string, string | null> => Object.fromEntries(Object.entries(obj(v)).map(([k, x]) => [k, str(x)]))

const toChange = (r: Raw): ChangeRequest => {
  const by = r.requestedBy ? obj(r.requestedBy) : null
  const ph = r.pharmacy ? obj(r.pharmacy) : null
  const dec = r.decidedBy
  return {
    id: Number(r.id),
    field: String(r.field ?? '') as ChangeField,
    label: cap(String(r.label ?? r.field ?? '').replace(/_/g, ' ')),
    oldValue: valueMap(r.oldValue),
    newValue: valueMap(r.newValue),
    documentFileId: num(r.documentFileId),
    note: str(r.note),
    status: (str(r.status) ?? 'pending') as ChangeStatus,
    requestedBy: by ? { id: num(by.id), name: String(by.name ?? '') } : null,
    decidedBy: dec && typeof dec === 'object' ? str(obj(dec).name) : str(dec),
    decidedAt: str(r.decidedAt),
    decisionNote: str(r.decisionNote),
    createdAt: String(r.createdAt ?? ''),
    pharmacy: ph ? { code: String(ph.code ?? ''), name: String(ph.name ?? '') } : null,
  }
}

export interface StoreProfile {
  code: string
  name: string
  kind: string
  status: string
  phone: string | null
  email: string | null
  location: { lat: number; lng: number } | null
  legal: { legalName: string | null; licenceNo: string | null; gstin: string | null; pharmacistName: string | null; pharmacistRegNo: string | null; address: StoreAddress }
  dlValidUntil: string | null
  requirePharmacistReg: boolean
  coverageKm: number | null
  /** How many pincodes it serves (0: no service area set). */
  servicePincodes: number
  storeStatus: StoreStatus
  pendingChanges: ChangeRequest[]
}

const toProfile = (r: Raw): StoreProfile => {
  const op = obj(r.operational)
  const loc = op.location ? obj(op.location) : null
  const lg = obj(r.legal)
  const ad = obj(lg.address)
  return {
    code: String(r.code ?? ''),
    name: String(r.name ?? ''),
    kind: String(r.kind ?? 'partner'),
    status: String(r.status ?? 'active'),
    phone: str(op.phone),
    email: str(op.email),
    location: loc && num(loc.lat) !== null && num(loc.lng) !== null ? { lat: Number(loc.lat), lng: Number(loc.lng) } : null,
    legal: {
      legalName: str(lg.legalName),
      licenceNo: str(lg.licenceNo),
      gstin: str(lg.gstin),
      pharmacistName: str(lg.pharmacistName),
      pharmacistRegNo: str(lg.pharmacistRegNo),
      address: { addressLine: str(ad.addressLine), locality: str(ad.locality), city: str(ad.city), pincode: str(ad.pincode), state: str(ad.state) },
    },
    dlValidUntil: str(r.dlValidUntil)?.slice(0, 10) ?? null,
    requirePharmacistReg: Boolean(r.requirePharmacistReg),
    coverageKm: num(r.coverageKm),
    servicePincodes: num(r.servicePincodes) ?? 0,
    storeStatus: toStoreStatus(r.storeStatus),
    pendingChanges: arr(r.pendingChanges).map((x) => toChange(obj(x))),
  }
}

/** GET /admin/pharmacies/:code/settings (the portal's profile shape). */
export async function getStoreProfile(code: string): Promise<StoreProfile> {
  return toProfile(await api.get<Raw>(`${P(code)}/settings`))
}

/* ---------------------------------------------------------------- hours */

export interface WeekDay {
  weekday: number
  label: string
  closed: boolean
  ranges: TimeRange[]
}

export interface StoreHours {
  configured: boolean
  days: WeekDay[]
  timezone: string
  storeStatus: StoreStatus
}

const toHours = (r: Raw): StoreHours => ({
  configured: Boolean(r.configured),
  days: arr(r.days).map((x) => {
    const d = obj(x)
    return { weekday: Number(d.weekday), label: String(d.label ?? ''), closed: Boolean(d.closed), ranges: toRanges(d.ranges) }
  }),
  timezone: String(r.timezone ?? 'Asia/Kolkata'),
  storeStatus: toStoreStatus(r.storeStatus),
})

export async function getStoreHours(code: string): Promise<StoreHours> {
  return toHours(await api.get<Raw>(`${P(code)}/settings/hours`))
}

/** PUT …/settings/hours: replaces the week. `[]` clears (always open). Errors keyed `hours.<i>.<field>`. */
export async function saveStoreHours(code: string, days: WeekDay[]): Promise<StoreHours> {
  const hours = days.flatMap((d): ({ weekday: number; closed: true } | { weekday: number; opens: string; closes: string })[] => (d.closed ? [{ weekday: d.weekday, closed: true }] : d.ranges.map((r) => ({ weekday: d.weekday, opens: r.opens, closes: r.closes }))))
  return toHours(await api.put<Raw>(`${P(code)}/settings/hours`, { hours }))
}

/** The rows `saveStoreHours` sends, in order: to map `hours.<i>` errors back to a day. */
export const hoursRows = (days: WeekDay[]) => days.flatMap((d): { weekday: number; range: number }[] => (d.closed ? [{ weekday: d.weekday, range: -1 }] : d.ranges.map((_, i) => ({ weekday: d.weekday, range: i }))))

export const clearStoreHours = (code: string) => api.put<Raw>(`${P(code)}/settings/hours`, { hours: [] }).then(toHours)

/* ---------------------------------------------------------------- holidays */

export interface Holiday {
  date: string
  weekday: string
  reason: string | null
  past: boolean
}

export async function getHolidays(code: string, all = false): Promise<Holiday[]> {
  const r = await api.get<unknown[]>(`${P(code)}/settings/holidays`, all ? { all: true } : undefined)
  return arr(r).map((x) => {
    const h = obj(x)
    return { date: String(h.date ?? '').slice(0, 10), weekday: String(h.weekday ?? ''), reason: str(h.reason), past: Boolean(h.past) }
  })
}

/** PUT …/settings/holidays: replaces today-onward holidays (past ones stay). Errors `holidays.<i>.date`. */
export async function saveHolidays(code: string, holidays: { date: string; reason?: string | null }[]): Promise<Holiday[]> {
  await api.put(`${P(code)}/settings/holidays`, { holidays: holidays.map((h) => ({ date: h.date, ...(h.reason?.trim() ? { reason: h.reason.trim() } : {}) })) })
  return getHolidays(code)
}

/* ---------------------------------------------------------------- service area */

export interface ServiceArea {
  pincodes: string[]
  storePincode: string | null
  coverageKm: number | null
  location: { lat: number; lng: number } | null
}

const toArea = (r: Raw): ServiceArea => {
  const loc = r.location ? obj(r.location) : null
  return { pincodes: arr(r.pincodes).map(String), storePincode: str(r.storePincode), coverageKm: num(r.coverageKm), location: loc && num(loc.lat) !== null ? { lat: Number(loc.lat), lng: Number(loc.lng) } : null }
}

export async function getServiceArea(code: string): Promise<ServiceArea> {
  return toArea(await api.get<Raw>(`${P(code)}/settings/service-area`))
}

/** PUT …/settings/service-area {pincodes} (≤ 500, 6 digits; `[]`: no service area). */
export async function saveServiceArea(code: string, pincodes: string[]): Promise<ServiceArea> {
  return toArea(await api.put<Raw>(`${P(code)}/settings/service-area`, { pincodes }))
}

/* ---------------------------------------------------------------- pause / resume */

/** POST …/settings/pause {reason 3–200, until? ISO ≤ 30 days}. */
export async function pauseStore(code: string, reason: string, until?: string | null): Promise<StoreProfile> {
  return toProfile(await api.post<Raw>(`${P(code)}/settings/pause`, { reason: reason.trim(), ...(until ? { until } : {}) }))
}

export async function resumeStore(code: string): Promise<StoreProfile> {
  return toProfile(await api.post<Raw>(`${P(code)}/settings/resume`))
}

/* ---------------------------------------------------------------- availability */

export interface UnavailableMedicine {
  medicineCode: string
  name: string
  pack: string | null
  since: string | null
}

/** GET /admin/pharmacies/:code/availability: the medicines it marked unavailable. */
export async function getAvailability(code: string): Promise<UnavailableMedicine[]> {
  const r = await api.get<unknown[]>(`${P(code)}/availability`)
  return arr(r).map((x) => {
    const m = obj(x)
    return { medicineCode: String(m.medicineCode ?? ''), name: String(m.name ?? ''), pack: str(m.pack), since: str(m.since) }
  })
}

/* ---------------------------------------------------------------- change requests */

export async function listChangeRequests(params: { status?: ChangeStatus | ''; pharmacy?: string; page?: number; limit?: number }): Promise<Paged<ChangeRequest>> {
  return paged(await api.get<unknown>('/admin/pharmacy/change-requests', { status: params.status || undefined, pharmacy: params.pharmacy, page: params.page ?? 1, limit: params.limit ?? 25 }), toChange)
}

export async function approveChange(id: number, note?: string): Promise<ChangeRequest> {
  return toChange(obj(await api.post<Raw>(`/admin/pharmacy/change-requests/${id}/approve`, note?.trim() ? { note: note.trim() } : {})))
}

export async function rejectChange(id: number, note: string): Promise<ChangeRequest> {
  return toChange(obj(await api.post<Raw>(`/admin/pharmacy/change-requests/${id}/reject`, { note: note.trim() })))
}

export const changeDocument = (id: number) => api.file(`/admin/pharmacy/change-requests/${id}/document/content`)

/* ---------------------------------------------------------------- documents */

export type DocType = 'drug_licence_20b' | 'drug_licence_21b' | 'gst_certificate' | 'pharmacist_registration' | 'fssai' | 'trade_licence' | 'other'
export type DocStatus = 'pending' | 'verified' | 'rejected'
export type ExpiryState = 'valid' | 'expiring' | 'expired'

export const DOC_TYPE_LABEL: Record<DocType, string> = {
  drug_licence_20b: 'Drug licence (Form 20B)',
  drug_licence_21b: 'Drug licence (Form 21B)',
  gst_certificate: 'GST certificate',
  pharmacist_registration: 'Pharmacist registration',
  fssai: 'FSSAI licence',
  trade_licence: 'Trade licence',
  other: 'Other document',
}

export interface PharmacyDocument {
  id: number
  type: DocType
  label: string
  number: string | null
  validFrom: string | null
  validUntil: string | null
  status: DocStatus
  expiry: { daysLeft: number; state: ExpiryState } | null
  current: boolean
  file: { id: number; name: string; mime: string; sizeBytes: number } | null
  staff: { staffId: number; name: string; pharmacistRegNo: string | null } | null
  /** `kdc`: uploaded by KDC+ on the pharmacy's behalf. */
  uploadedBy: { id: number | null; name: string; kdc: boolean } | null
  uploadedAt: string
  review: { by: string | null; at: string | null; note: string | null } | null
  replacedBy: number | null
  supersededAt: string | null
  pharmacy: { code: string; name: string } | null
}

const day = (v: unknown) => str(v)?.slice(0, 10) ?? null

export const toDocument = (r: Raw): PharmacyDocument => {
  const ex = r.expiry ? obj(r.expiry) : null
  const f = r.file ? obj(r.file) : null
  const st = r.staff ? obj(r.staff) : null
  const up = r.uploadedBy ? obj(r.uploadedBy) : null
  const rv = r.review ? obj(r.review) : null
  const ph = r.pharmacy ? obj(r.pharmacy) : null
  const type = String(r.type ?? 'other') as DocType
  return {
    id: Number(r.id),
    type,
    label: String(r.label ?? DOC_TYPE_LABEL[type] ?? type),
    number: str(r.number),
    validFrom: day(r.validFrom),
    validUntil: day(r.validUntil),
    status: (str(r.status) ?? 'pending') as DocStatus,
    expiry: ex ? { daysLeft: Number(ex.daysLeft ?? 0), state: (str(ex.state) ?? 'valid') as ExpiryState } : null,
    current: r.current !== false,
    file: f ? { id: Number(f.id), name: String(f.name ?? 'document'), mime: String(f.mime ?? ''), sizeBytes: Number(f.sizeBytes ?? 0) } : null,
    staff: st ? { staffId: Number(st.staffId), name: String(st.name ?? ''), pharmacistRegNo: str(st.pharmacistRegNo) } : null,
    uploadedBy: up ? { id: num(up.id), name: String(up.name ?? ''), kdc: up.kdc === true } : null,
    uploadedAt: String(r.uploadedAt ?? r.createdAt ?? ''),
    review: rv ? { by: rv.by && typeof rv.by === 'object' ? str(obj(rv.by).name) : str(rv.by), at: str(rv.at), note: str(rv.note) } : null,
    replacedBy: num(r.replacedBy),
    supersededAt: str(r.supersededAt),
    pharmacy: ph ? { code: String(ph.code ?? ''), name: String(ph.name ?? '') } : null,
  }
}

/** GET /admin/pharmacy/documents (the queue across pharmacies): `status=pending`, or verified ones `expiringWithin` N days. */
export async function listDocuments(params: { status?: DocStatus | ''; type?: DocType | ''; pharmacy?: string; expiringWithin?: number; page?: number; limit?: number }): Promise<Paged<PharmacyDocument>> {
  return paged(await api.get<unknown>('/admin/pharmacy/documents', { status: params.status || undefined, type: params.type || undefined, pharmacy: params.pharmacy, expiringWithin: params.expiringWithin, page: params.page ?? 1, limit: params.limit ?? 25 }), toDocument)
}

/** GET /admin/pharmacies/:code/documents (current only unless `history`). */
export async function listPartnerDocuments(code: string, history = false): Promise<PharmacyDocument[]> {
  const r = await api.get<unknown>(`${P(code)}/documents`, history ? { history: true } : undefined)
  const rows = Array.isArray(r) ? r : arr(obj(r).rows)
  return rows.map((x) => toDocument(obj(x)))
}

export const documentFile = (id: number) => api.file(`/admin/pharmacy/documents/${id}/content`)

export async function verifyDocument(id: number, note?: string): Promise<PharmacyDocument> {
  return toDocument(obj(await api.post<Raw>(`/admin/pharmacy/documents/${id}/verify`, note?.trim() ? { note: note.trim() } : {})))
}

export async function rejectDocument(id: number, note: string): Promise<PharmacyDocument> {
  return toDocument(obj(await api.post<Raw>(`/admin/pharmacy/documents/${id}/reject`, { note: note.trim() })))
}

/** The body of an upload on the pharmacy's behalf; `verify` (pharmacy.approve) verifies it at once. */
export interface PartnerDocumentInput {
  type: DocType
  number?: string
  validFrom?: string
  validUntil?: string
  fileId: number
  staffId?: number
  verify?: boolean
}

/** POST /files purpose pharmacy_document (PDF, JPG or PNG), before creating the document. */
export const uploadPartnerDocumentFile = (file: File) => api.upload(file, 'pharmacy_document')

/** POST /admin/pharmacies/:code/documents (pharmacy.edit): KDC+ uploads a document for the pharmacy. */
export async function uploadPartnerDocument(code: string, input: PartnerDocumentInput): Promise<PharmacyDocument> {
  return toDocument(obj(await api.post<Raw>(`${P(code)}/documents`, input)))
}

/** POST /admin/pharmacies/:code/documents/:id/replace: the renewed copy (same type and staff member). */
export async function replacePartnerDocument(code: string, id: number, input: Omit<PartnerDocumentInput, 'type' | 'staffId'>): Promise<PharmacyDocument> {
  return toDocument(obj(await api.post<Raw>(`${P(code)}/documents/${id}/replace`, input)))
}

/* ---------------------------------------------------------------- compliance checklist */

export type ComplianceState = 'missing' | 'pending' | 'rejected' | 'verified' | 'expiring' | 'expired'

export interface Compliance {
  complianceHold: { since: string | null; reason: string | null } | null
  dlValidUntil: string | null
  licenceNo: string | null
  requirements: { type: DocType; label: string; state: ComplianceState; document: PharmacyDocument | null }[]
  pharmacists: { staffId: number; name: string; pharmacistRegNo: string | null; regValidUntil: string | null; state: ComplianceState; document: PharmacyDocument | null }[]
  pendingReview: number
}

export async function getCompliance(code: string): Promise<Compliance> {
  const r = obj(await api.get<Raw>(`${P(code)}/compliance`))
  const hold = r.complianceHold ? obj(r.complianceHold) : null
  return {
    complianceHold: hold ? { since: str(hold.since), reason: str(hold.reason) } : null,
    dlValidUntil: day(r.dlValidUntil),
    licenceNo: str(r.licenceNo),
    requirements: arr(r.requirements).map((x) => {
      const q = obj(x)
      return { type: String(q.type) as DocType, label: String(q.label ?? ''), state: (str(q.state) ?? 'missing') as ComplianceState, document: q.document ? toDocument(obj(q.document)) : null }
    }),
    pharmacists: arr(r.pharmacists).map((x) => {
      const q = obj(x)
      return { staffId: Number(q.staffId), name: String(q.name ?? ''), pharmacistRegNo: str(q.pharmacistRegNo), regValidUntil: day(q.regValidUntil), state: (str(q.state) ?? 'missing') as ComplianceState, document: q.document ? toDocument(obj(q.document)) : null }
    }),
    pendingReview: num(r.pendingReview) ?? 0,
  }
}

/* ---------------------------------------------------------------- registers */

export type RegisterSchedule = 'H1' | 'X'

export interface RegisterRow {
  date: string
  invoiceNo: string | null
  orderCode: string
  patient: { name: string; address: string | null }
  prescriber: { name: string | null; regNo: string | null }
  rxDate: string | null
  drug: { code: string; name: string; schedule: string }
  quantity: number
  batchNo: string | null
  expiryDate: string | null
  dispensedBy: { name: string | null; regNo: string | null }
}

export interface Register {
  schedule: RegisterSchedule
  from: string
  to: string
  total: number
  rows: RegisterRow[]
}

const regQuery = (q: { schedule: RegisterSchedule; from?: string; to?: string }) => ({ schedule: q.schedule, from: q.from || undefined, to: q.to || undefined })

export async function getRegister(code: string, q: { schedule: RegisterSchedule; from?: string; to?: string }): Promise<Register> {
  const r = obj(await api.get<Raw>(`${P(code)}/registers`, regQuery(q)))
  return {
    schedule: (str(r.schedule) ?? q.schedule) as RegisterSchedule,
    from: String(r.from ?? q.from ?? ''),
    to: String(r.to ?? q.to ?? ''),
    total: num(r.total) ?? 0,
    rows: arr(r.rows).map((x) => {
      const o = obj(x)
      const pt = obj(o.patient)
      const pr = obj(o.prescriber)
      const dr = obj(o.drug)
      const db = obj(o.dispensedBy)
      return {
        date: day(o.date) ?? '',
        invoiceNo: str(o.invoiceNo),
        orderCode: String(o.orderCode ?? ''),
        patient: { name: String(pt.name ?? ''), address: str(pt.address) },
        prescriber: { name: str(pr.name), regNo: str(pr.regNo) },
        rxDate: day(o.rxDate),
        drug: { code: String(dr.code ?? ''), name: String(dr.name ?? ''), schedule: String(dr.schedule ?? '') },
        quantity: Number(o.quantity ?? 0),
        batchNo: str(o.batchNo),
        expiryDate: day(o.expiryDate),
        dispensedBy: { name: str(db.name), regNo: str(db.regNo) },
      }
    }),
  }
}

/** GET …/registers.csv (up to 10,000 rows). */
export const registerCsv = (code: string, q: { schedule: RegisterSchedule; from?: string; to?: string }) => api.file(`${P(code)}/registers.csv`, regQuery(q))

/* ---------------------------------------------------------------- activity */

export interface ActivityRow {
  id: number
  at: string
  action: string
  label: string
  actor: { kind: 'staff' | 'kdc' | 'agent' | 'system' | 'patient' | string; staffId: number | null; name: string | null }
  entity: { type: string | null; id: string | null }
  changes: Record<string, unknown> | null
}

export async function listActivity(code: string, params: { actor?: number; action?: string; from?: string; to?: string; page?: number; limit?: number }): Promise<Paged<ActivityRow>> {
  return paged(await api.get<unknown>(`${P(code)}/audit`, { actor: params.actor, action: params.action || undefined, from: params.from || undefined, to: params.to || undefined, page: params.page ?? 1, limit: params.limit ?? 25 }), (r) => {
    const a = obj(r.actor)
    const e = obj(r.entity)
    return {
      id: Number(r.id),
      at: String(r.at ?? ''),
      action: String(r.action ?? ''),
      label: String(r.label ?? r.action ?? ''),
      actor: { kind: String(a.kind ?? 'system'), staffId: num(a.staffId), name: str(a.name) },
      entity: { type: str(e.type), id: str(e.id) },
      changes: r.changes && typeof r.changes === 'object' ? (r.changes as Record<string, unknown>) : null,
    }
  })
}

/* ---------------------------------------------------------------- assignment */

export type RefusalCode = 'inactive' | 'compliance_hold' | 'paused' | 'holiday' | 'closed_for_slot' | 'pincode_not_served'

export interface AssignRule {
  code: RefusalCode | 'closed_now' | 'no_service_area' | string
  message: string
  overridable: boolean
}

export interface AssignOption {
  code: string
  name: string
  label: string
  kind: string
  locality: string | null
  /** It has the order now. */
  current: boolean
  ok: boolean
  refusals: AssignRule[]
  warnings: AssignRule[]
  canOverride: boolean
  stock: { ok: boolean; short: { name: string; need: number; available: number; unavailable: boolean }[] }
}

const toRule = (x: unknown): AssignRule => {
  const r = obj(x)
  return { code: String(r.code ?? ''), message: String(r.message ?? ''), overridable: Boolean(r.overridable) }
}

/** GET /admin/pharmacy/orders/:code/assign-options: every active pharmacy (KDC+ Store too), best first. */
export async function getAssignOptions(orderCode: string): Promise<AssignOption[]> {
  const r = await api.get<unknown>(`/admin/pharmacy/orders/${enc(orderCode)}/assign-options`)
  const rows = Array.isArray(r) ? r : arr(obj(r).rows)
  return rows.map((x) => {
    const o = obj(x)
    const st = obj(o.stock)
    return {
      code: String(o.code ?? ''),
      name: String(o.name ?? ''),
      label: String(o.label ?? o.name ?? ''),
      kind: String(o.kind ?? 'partner'),
      locality: str(o.locality),
      current: Boolean(o.current),
      ok: Boolean(o.ok),
      refusals: arr(o.refusals).map(toRule),
      warnings: arr(o.warnings).map(toRule),
      canOverride: Boolean(o.canOverride),
      stock: {
        ok: st.ok !== false,
        short: arr(st.short).map((y) => {
          const s = obj(y)
          return { name: String(s.name ?? ''), need: Number(s.need ?? 0), available: Number(s.available ?? 0), unavailable: Boolean(s.unavailable) }
        }),
      },
    }
  })
}

export interface AssignResult {
  order: AdminPharmacyOrder
  warnings: AssignRule[]
  overridden: string[]
  overrideReason: string | null
}

/**
 * POST /admin/pharmacy/orders/:code/assign {pharmacyCode, override?, overrideReason?}. A refusal is a
 * 409 `errorCode: assignment_refused` with `details.refusals`; short stock a 409 `errors.pharmacyCode`.
 */
export async function assignToPharmacy(orderCode: string, pharmacyCode: string, override?: { reason: string }): Promise<AssignResult> {
  const r = await api.post<OrderRow & { assignment?: Raw }>(`/admin/pharmacy/orders/${enc(orderCode)}/assign`, { pharmacyCode, ...(override ? { override: true, overrideReason: override.reason.trim() } : {}) })
  const a = obj(r.assignment)
  return { order: toOrder(r), warnings: arr(a.warnings).map(toRule), overridden: arr(a.overridden).map((x) => (typeof x === 'string' ? x : String(obj(x).code ?? ''))), overrideReason: str(a.overrideReason) }
}

/* ---------------------------------------------------------------- review queue counts */

/** Pharmacies in review, pending change requests and documents waiting for review (one row each is enough for the totals). */
export async function getReviewCounts(): Promise<{ pharmacies: number; medicines: number; changes: number; documents: number; expiring: number }> {
  const [p, m, c, d, e] = await Promise.all([listPharmaciesInReview(1), listMedicineRequests({ status: 'pending', limit: 1 }), listChangeRequests({ status: 'pending', limit: 1 }), listDocuments({ status: 'pending', limit: 1 }), listDocuments({ status: 'verified', expiringWithin: 30, limit: 1 })])
  return { pharmacies: p.total, medicines: m.total, changes: c.total, documents: d.total, expiring: e.total }
}
