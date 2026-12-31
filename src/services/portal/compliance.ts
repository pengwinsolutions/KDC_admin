/**
 * Partner portal compliance and records (Wave 3, docs/pharmacy-wave3-api.md): licence and
 * registration documents, medicine availability, the Schedule H1 / X registers and the
 * store's activity log. Live only.
 */
import { api, request } from '@/lib/api/http'
import type { Paged } from '@/types'

const BASE = '/pharmacy-portal'

/* ---------------------------------------------------------------- documents */

export const DOCUMENT_TYPES = ['drug_licence_20b', 'drug_licence_21b', 'gst_certificate', 'pharmacist_registration', 'fssai', 'trade_licence', 'other'] as const
export type DocumentType = (typeof DOCUMENT_TYPES)[number]

export const DOCUMENT_LABEL: Record<DocumentType, string> = {
  drug_licence_20b: 'Drug licence (Form 20B)',
  drug_licence_21b: 'Drug licence (Form 21B)',
  gst_certificate: 'GST certificate',
  pharmacist_registration: 'Pharmacist registration',
  fssai: 'FSSAI licence',
  trade_licence: 'Trade licence',
  other: 'Other document',
}

/** The server's rules: a number for licences, GST and registrations; a valid-until for all but GST and other. */
export const NEEDS_NUMBER: DocumentType[] = ['drug_licence_20b', 'drug_licence_21b', 'gst_certificate', 'pharmacist_registration']
export const NO_EXPIRY: DocumentType[] = ['gst_certificate', 'other']

export type DocumentStatus = 'pending' | 'verified' | 'rejected'
export type ComplianceState = 'missing' | 'pending' | 'rejected' | 'verified' | 'expiring' | 'expired'

export interface ComplianceDocument {
  id: number
  type: DocumentType
  label: string
  number: string | null
  validFrom: string | null
  validUntil: string | null
  status: DocumentStatus
  expiry: { daysLeft: number; state: 'valid' | 'expiring' | 'expired' } | null
  current: boolean
  file: { id: number; name: string; mime: string; sizeBytes: number } | null
  staff: { staffId: number; name: string | null; pharmacistRegNo: string | null } | null
  /** KDC+ uploads on the store's behalf show as {id: null, name: 'KDC+', kdc: true}. */
  uploadedBy: { id: number | null; name: string | null; kdc?: boolean } | null
  uploadedAt: string
  review: { by: string | null; at: string | null; note: string | null } | null
  replacedBy: number | null
  supersededAt: string | null
}

export interface ComplianceSummary {
  complianceHold: { since: string | null; reason: string | null } | null
  dlValidUntil: string | null
  licenceNo: string | null
  requirements: { type: DocumentType; label: string; state: ComplianceState; document: ComplianceDocument | null }[]
  pharmacists: { staffId: number; name: string | null; pharmacistRegNo: string | null; regValidUntil: string | null; state: ComplianceState; document: ComplianceDocument | null }[]
  pendingReview: number
}

export const getCompliance = () => api.get<ComplianceSummary>(`${BASE}/compliance`)

/** Current documents, or every copy with `history`. */
export const listDocuments = (q: { type?: DocumentType; status?: DocumentStatus; history?: boolean } = {}) => api.get<ComplianceDocument[]>(`${BASE}/compliance/documents`, { type: q.type, status: q.status, history: q.history || undefined })

export const documentContent = (id: number) => api.file(`${BASE}/compliance/documents/${id}/content`)

export interface DocumentInput {
  type: DocumentType
  number?: string
  validFrom?: string
  validUntil?: string
  fileId: number
  staffId?: number
}

export const uploadDocument = (input: DocumentInput) => api.post<ComplianceDocument>(`${BASE}/compliance/documents`, input)

/** The renewed copy (same type and staff member); a verified one stays in force until this one is verified. */
export const replaceDocument = (id: number, input: Omit<DocumentInput, 'type' | 'staffId'>) => api.post<ComplianceDocument>(`${BASE}/compliance/documents/${id}/replace`, input)

/* ---------------------------------------------------------------- medicine availability */

export interface UnavailableMedicine {
  medicineCode: string
  name: string
  pack: string | null
  available: false
  since: string | null
}

export const listUnavailable = () => api.get<UnavailableMedicine[]>(`${BASE}/catalogue/availability`)

/** PUT catalogue/availability {medicineCodes[1–200], available}. */
export const setAvailability = (medicineCodes: string[], available: boolean) => api.put<{ updated: number; available: boolean; medicineCodes: string[] }>(`${BASE}/catalogue/availability`, { medicineCodes, available })

/** POST catalogue/:code/photo (multipart: file), or DELETE with null. Every pharmacy and patient sees it. */
export function setCataloguePhoto(medicineCode: string, photo: Blob | null) {
  const path = `${BASE}/catalogue/${encodeURIComponent(medicineCode)}/photo`
  if (!photo) return api.del<{ photoUrl: string | null }>(path)
  const form = new FormData()
  form.set('file', photo, 'medicine.jpg')
  return request<{ photoUrl: string | null }>('POST', path, { body: form })
}

/* ---------------------------------------------------------------- registers */

export type RegisterSchedule = 'H1' | 'X'

export interface RegisterRow {
  date: string
  invoiceNo: string | null
  orderCode: string
  patient: { name: string | null; address: string | null }
  prescriber: { name: string | null; regNo: string | null }
  rxDate: string | null
  drug: { code: string; name: string; schedule: string | null }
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

export const getRegister = (schedule: RegisterSchedule, from?: string, to?: string) => api.get<Register>(`${BASE}/reports/registers`, { schedule, from, to })

/** The server's CSV (reports.export): BOM, quoted, formula-safe, up to 10,000 rows. */
export const registerCsv = (schedule: RegisterSchedule, from?: string, to?: string) => api.file(`${BASE}/reports/registers.csv`, { schedule, from, to })

/* ---------------------------------------------------------------- activity log */

export type ActorKind = 'staff' | 'kdc' | 'agent' | 'system' | 'patient'

export interface ActivityRow {
  id: number
  at: string
  action: string
  label: string
  actor: { kind: ActorKind; staffId: number | null; name: string | null }
  entity: { type: string | null; id: string | null } | null
  changes: Record<string, unknown> | null
}

export interface ActivityQuery {
  actor?: string
  action?: string
  from?: string
  to?: string
  page: number
  limit: number
}

export const listActivity = (q: ActivityQuery) => api.get<Paged<ActivityRow>>(`${BASE}/audit`, { ...q, limit: Math.min(q.limit, 100) })
