/**
 * Partner portal store settings (Wave 3, docs/pharmacy-wave3-api.md): the store profile,
 * opening hours, holidays, delivery area, pause / resume and legal-detail change
 * requests. Live only (the demo has no pharmacy server).
 */
import { api } from '@/lib/api/http'
import type { Paged } from '@/types'

const BASE = '/pharmacy-portal/settings'

/* ---------------------------------------------------------------- status */

export interface TimeRange {
  opens: string
  closes: string
}

/** Whether the store takes orders now (`storeStatus` on the server). */
export interface StoreStatus {
  openNow: boolean
  withinHours: boolean
  hoursConfigured: boolean
  holidayToday: { date: string; reason: string | null } | null
  /** Today's ranges (null: no hours set, always open; [] closed today). */
  today: TimeRange[] | null
  nextOpensAt: string | null
  acceptingOrders: boolean
  pause: { until: string | null; reason: string | null } | null
  complianceHold: { since: string | null; reason: string | null } | null
}

export type StoreState = 'open' | 'closed' | 'paused' | 'hold' | 'inactive'

/** The one word for the header pill, worst first: compliance hold, paused, closed, open. */
export function storeStateOf(s: StoreStatus, active = true): StoreState {
  if (s.complianceHold) return 'hold'
  if (!active) return 'inactive'
  if (s.pause || !s.acceptingOrders) return 'paused'
  return s.openNow ? 'open' : 'closed'
}

/* ---------------------------------------------------------------- profile */

export interface StoreAddress {
  addressLine: string
  locality: string
  city: string
  pincode: string
  state: string
}

export interface GeoPoint {
  lat: number
  lng: number
}

export type ChangeField = 'licence_no' | 'gstin' | 'pharmacist' | 'address' | 'legal_name'
export type ChangeStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn'

export interface ChangeRequest {
  id: number
  field: ChangeField
  label: string
  oldValue: Record<string, unknown> | null
  newValue: Record<string, unknown> | null
  documentFileId: number | null
  note: string | null
  status: ChangeStatus
  requestedBy: { id: number; name: string | null } | null
  decidedAt: string | null
  decisionNote: string | null
  createdAt: string
}

export interface StoreProfile {
  code: string
  name: string
  kind: string
  status: string
  operational: { phone: string | null; email: string | null; location: GeoPoint | null }
  legal: { legalName: string | null; licenceNo: string | null; gstin: string | null; pharmacistName: string | null; pharmacistRegNo: string | null; address: StoreAddress }
  dlValidUntil: string | null
  requirePharmacistReg: boolean
  coverageKm: number | null
  servicePincodes: number
  storeStatus: StoreStatus
  pendingChanges: ChangeRequest[]
}

export const getProfile = () => api.get<StoreProfile>(`${BASE}/profile`)

/** PUT settings/profile {phone?, email? (null clears), lat?, lng? (together; null clears)} → the profile. */
export const saveProfile = (input: { phone?: string; email?: string | null; lat?: number | null; lng?: number | null }) => api.put<StoreProfile>(`${BASE}/profile`, input)

/** POST settings/pause {reason 3–200, until? ISO ≤ 30 days} → the profile. */
export const pauseOrders = (reason: string, until?: string) => api.post<StoreProfile>(`${BASE}/pause`, { reason, ...(until ? { until } : {}) })

/** POST settings/resume → the profile (nothing changes when not paused). */
export const resumeOrders = () => api.post<StoreProfile>(`${BASE}/resume`)

/* ---------------------------------------------------------------- hours */

export interface HoursDay {
  weekday: number
  label: string
  closed: boolean
  ranges: TimeRange[]
}

export interface StoreHours {
  configured: boolean
  days: HoursDay[]
  timezone: string
  storeStatus: StoreStatus
}

export type HoursRow = { weekday: number; opens: string; closes: string } | { weekday: number; closed: true }

export const getHours = () => api.get<StoreHours>(`${BASE}/hours`)
/** PUT settings/hours: replaces the week ([] clears: always open). Errors are keyed `hours.<i>.<field>`. */
export const saveHours = (hours: HoursRow[]) => api.put<StoreHours>(`${BASE}/hours`, { hours })

/* ---------------------------------------------------------------- holidays */

export interface Holiday {
  date: string
  weekday: string | number | null
  reason: string | null
  past: boolean
}

export const getHolidays = (all = false) => api.get<Holiday[]>(`${BASE}/holidays`, { all: all || undefined })
/** PUT settings/holidays: replaces the upcoming ones (past ones stay). Errors `holidays.<i>.date`. */
export const saveHolidays = (holidays: { date: string; reason?: string }[]) => api.put<Holiday[]>(`${BASE}/holidays`, { holidays })

/* ---------------------------------------------------------------- service area */

export interface ServiceArea {
  pincodes: string[]
  storePincode: string | null
  coverageKm: number | null
  location: GeoPoint | null
}

export const getServiceArea = () => api.get<ServiceArea>(`${BASE}/service-area`)
/** PUT settings/service-area {pincodes[] ≤ 500, 6 digits; duplicates dropped}. */
export const saveServiceArea = (pincodes: string[]) => api.put<ServiceArea>(`${BASE}/service-area`, { pincodes })

/* ---------------------------------------------------------------- change requests */

export const CHANGE_FIELD_LABEL: Record<ChangeField, string> = {
  legal_name: 'Legal name',
  licence_no: 'Drug licence number',
  gstin: 'GSTIN',
  pharmacist: 'Registered pharmacist',
  address: 'Store address',
}

export const listChangeRequests = (status?: ChangeStatus, page = 1, limit = 25) => api.get<Paged<ChangeRequest>>(`${BASE}/change-requests`, { status, page, limit })

/** POST settings/change-requests {field, <its fields>, documentFileId?, note?} → 201 the request. */
export const requestChange = (input: { field: ChangeField; documentFileId?: number; note?: string } & Record<string, string | number | undefined>) => api.post<ChangeRequest>(`${BASE}/change-requests`, input)

export const withdrawChangeRequest = (id: number) => api.post<ChangeRequest>(`${BASE}/change-requests/${id}/withdraw`)

export const changeRequestDocument = (id: number) => api.file(`${BASE}/change-requests/${id}/document/content`)

/* ---------------------------------------------------------------- uploads */

export interface UploadRules {
  maxMb: number
  types: string[]
}

/** The server's defaults, until /config/public answers. */
export const DEFAULT_UPLOAD_RULES: UploadRules = { maxMb: 10, types: ['image/jpeg', 'image/png', 'image/heic', 'application/pdf'] }
let rules: Promise<UploadRules> | null = null

/** What the server accepts (Settings → Uploads), once per page load. */
export const getUploadRules = (): Promise<UploadRules> =>
  (rules ??= api
    .get<{ uploads?: { maxFileSizeMb?: number; allowedTypes?: string[] } }>('/config/public', { app: 'admin' })
    .then((c) => ({ maxMb: c?.uploads?.maxFileSizeMb ?? DEFAULT_UPLOAD_RULES.maxMb, types: c?.uploads?.allowedTypes?.length ? c.uploads.allowedTypes : DEFAULT_UPLOAD_RULES.types }))
    .catch(() => {
      rules = null
      return DEFAULT_UPLOAD_RULES
    }))

/** POST /files purpose pharmacy_document: a compliance document or a change-request proof (PDF or image). */
export const uploadPharmacyDocument = (file: File) => api.upload(file, 'pharmacy_document')
