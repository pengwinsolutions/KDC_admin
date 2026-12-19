/**
 * The patient's account on the web: profile, family, medical information, addresses,
 * preferences, records and documents, KDC+ Plus, notifications, help and legal pages.
 * The same endpoints as the KDC+ patient app (KDC_patient_app/src/services/live/*).
 */
import { api } from '@/lib/api/http'
import type { AddressView } from '@/features/patient-portal/shared/pickers'
import type { IdentityDocument } from '@/types'
import { listMembers, type MeView, type MemberView } from './patient'

const enc = encodeURIComponent

/* ---------------------------------------------------------------- shared rules (the app's) */

export const GENDERS = ['male', 'female', 'other'] as const
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'] as const
/** Family relations a patient can add (the account holder is "self"). */
export const RELATIONS = ['spouse', 'son', 'daughter', 'mother', 'father', 'other'] as const
export const ADDRESS_LABELS = ['home', 'office', 'other'] as const
export const EMERGENCY_RELATIONS = ['Spouse', 'Parent', 'Child', 'Sibling', 'Friend', 'Other']

export const PERSON_NAME = /^[\p{L} .'-]+$/u
export const nameError = (v: string) => (v.trim().length < 2 ? 'Enter the full name' : !PERSON_NAME.test(v.trim()) ? 'Use letters only' : null)
/** 10 digits, with or without +91 and spaces. */
export const normalizeMobile = (s: string) => {
  const d = s.replace(/\D/g, '')
  return d.length === 12 && d.startsWith('91') ? d.slice(2) : d
}
export const mobileError = (v: string, required = false) => (!v.trim() ? (required ? 'Enter a 10-digit mobile number' : null) : /^[6-9]\d{9}$/.test(normalizeMobile(v)) ? null : 'Enter a 10-digit mobile number')
export const emailError = (v: string) => (!v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? null : 'Enter a valid email address')
export const formatMobile = (m: string | null | undefined) => {
  if (!m) return ''
  const d = normalizeMobile(m)
  return `+91 ${d.slice(0, 5)} ${d.slice(5)}`
}
/** "A-" → "A−" for display, as the app shows it. */
export const displayBlood = (b: string | null | undefined) => (b ? b.replace('-', '−') : '')
export const titleCase = (s: string | null | undefined) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '')

/** Today in IST, "YYYY-MM-DD" (the latest date of birth allowed). */
export const todayIst = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
/** The earliest date of birth allowed: today (IST) minus 120 years, as the server checks. */
export const minDobIst = () => {
  const t = todayIst()
  return `${Number(t.slice(0, 4)) - 120}${t.slice(4)}`
}
export const dobError = (v: string) => (!v ? 'Select a date of birth' : v > todayIst() ? 'The date of birth can’t be in the future' : v < minDobIst() ? 'Enter a date of birth within the last 120 years' : null)
/** Under 18 today (IST). */
export const isMinor = (dob: string) => {
  const t = todayIst()
  return dob > `${Number(t.slice(0, 4)) - 18}${t.slice(4)}`
}
/** The account holder's date of birth: as `dobError`, and 18 or over (as the server, not asked of one already `saved`). */
export const holderDobError = (v: string, saved?: string) => dobError(v) ?? (v !== saved && isMinor(v) ? 'KDC+ accounts are for people aged 18 or over. A parent or guardian can add you to theirs.' : null)

/* ---------------------------------------------------------------- profile */

export interface ProfileInput {
  name: string
  dob: string
  gender: string
  email: string
  bloodGroup: string
  city?: string
}

export interface ConsentNotice {
  version: string
  title: string
  intro: string
  items: { data: string; purpose: string }[]
  rights: string[]
}
/** GET /legal/consent-notice: what is stored and why, shown before consent is asked. */
export const getConsentNotice = () => api.get<ConsentNotice>('/legal/consent-notice')

/** PATCH /patient/me. On the first save (profile setup), with the version of the notice consented to. */
export function saveProfile(p: ProfileInput, consentNoticeVersion?: string) {
  const body: Record<string, unknown> = { name: p.name.trim(), dob: p.dob, gender: p.gender, bloodGroup: p.bloodGroup || null, email: p.email.trim() || null }
  if (p.city !== undefined) body.city = p.city.trim() || null
  if (consentNoticeVersion) Object.assign(body, { consent: true, consentNoticeVersion })
  return api.patch<MeView>('/patient/me', body)
}

/* ---------------------------------------------------------------- family */

export interface MemberInput {
  name: string
  relation: string
  dob: string
  gender: string
  bloodGroup: string
  mobile: string
}

const memberBody = (m: MemberInput, withRelation: boolean, guardianConsent: boolean) => ({
  name: m.name.trim(),
  dob: m.dob,
  gender: m.gender,
  bloodGroup: m.bloodGroup || null,
  mobile: m.mobile.trim() ? normalizeMobile(m.mobile) : null,
  ...(withRelation ? { relation: m.relation } : {}),
  ...(guardianConsent ? { guardianConsent: true } : {}),
})

/** `guardianConsent`: the account holder ticked the guardian's consent (needed for under 18s). */
export const addMember = (m: MemberInput, guardianConsent: boolean) => api.post<MemberView>('/patient/members', memberBody(m, true, guardianConsent))
export const updateMember = (id: number, m: MemberInput, isSelf: boolean, guardianConsent: boolean) => api.patch<MemberView>(`/patient/members/${id}`, memberBody(m, !isSelf, guardianConsent))
/** 409 with the server's reason while the member has upcoming bookings. */
export const removeMember = (id: number) => api.del(`/patient/members/${id}`)

/* ---------------------------------------------------------------- medical */

export interface MedicalView {
  memberId: number
  bloodGroup: string | null
  heightCm: number | null
  weightKg: number | null
  allergies: string[]
  conditions: string[]
  medications: string[]
  surgeries: string[]
  emergencyContact: { name: string; relation: string; mobile: string } | null
}
export type MedicalInput = Omit<MedicalView, 'memberId'>

export const getMedical = (memberId: number) => api.get<MedicalView>(`/patient/members/${memberId}/medical`)
export const saveMedical = (memberId: number, m: Partial<MedicalInput>) => api.put<MedicalView>(`/patient/members/${memberId}/medical`, m)

export const HEIGHT_CM = { min: 30, max: 250 }
export const WEIGHT_KG = { min: 1, max: 300 }
export const LIST_MAX_ITEMS = 30
export const ITEM_MAX_LENGTH = 120

/** "172", "172 cm", "68.5" → number; null when blank or not a number (one decimal at most). */
export const parseMeasure = (v: string) => {
  const m = /^\s*(\d{1,3}(?:\.\d)?)\s*(cm|kg)?\s*$/i.exec(v ?? '')
  return m ? Number(m[1]) : null
}
export const measureError = (v: string, range: { min: number; max: number }, unit: 'cm' | 'kg') => {
  if (!v.trim()) return null
  const n = parseMeasure(v)
  if (n === null) return `Enter a number in ${unit}`
  return n < range.min || n > range.max ? `Between ${range.min} and ${range.max} ${unit}` : null
}

export type BmiBand = 'Underweight' | 'Healthy' | 'Overweight' | 'Obese'
/** BMI with the Asian adult cut-offs India's guidelines use; adults only. */
export function bmi(heightCm: number | null, weightKg: number | null, age?: number | null): { value: number; band: BmiBand } | null {
  if (!heightCm || !weightKg || (age != null && age < 18)) return null
  const value = Math.round((weightKg / (heightCm / 100) ** 2) * 10) / 10
  return { value, band: value < 18.5 ? 'Underweight' : value < 23 ? 'Healthy' : value < 25 ? 'Overweight' : 'Obese' }
}

export type MedicalListKey = 'allergies' | 'conditions' | 'medications' | 'surgeries'
export const SUGGESTIONS: Record<MedicalListKey, string[]> = {
  allergies: ['Penicillin', 'Sulfa drugs', 'Aspirin', 'Ibuprofen', 'Peanuts', 'Shellfish', 'Eggs', 'Milk (lactose)', 'Latex', 'Dust mites', 'Pollen'],
  conditions: ['Type 2 diabetes', 'High blood pressure', 'Thyroid (hypothyroidism)', 'Asthma', 'High cholesterol', 'Heart disease', 'Kidney disease', 'PCOS', 'Arthritis', 'Migraine'],
  medications: ['Metformin', 'Telmisartan', 'Amlodipine', 'Atorvastatin', 'Thyroxine', 'Aspirin (low dose)', 'Insulin', 'Salbutamol inhaler'],
  surgeries: ['Appendectomy', 'Caesarean section', 'Gallbladder removal', 'Hernia repair', 'Cataract surgery', 'Knee replacement', 'Angioplasty / stent'],
}

/** Adds an entry the way the app does: trimmed, no duplicates, within the server's limits. */
export function addEntry(list: string[], raw: string): { list: string[]; error: string | null } {
  const value = raw.trim().replace(/\s+/g, ' ')
  if (!value) return { list, error: null }
  if (value.length > ITEM_MAX_LENGTH) return { list, error: `Keep each entry under ${ITEM_MAX_LENGTH} characters` }
  if (list.some((v) => v.toLowerCase() === value.toLowerCase())) return { list, error: `${value} is already added` }
  if (list.length >= LIST_MAX_ITEMS) return { list, error: `Up to ${LIST_MAX_ITEMS} entries` }
  return { list: [...list, value], error: null }
}

/** The essentials a doctor (or an emergency) needs. */
export const essentials = (m: MedicalView) => [
  { label: 'Blood group', done: Boolean(m.bloodGroup) },
  { label: 'Height and weight', done: m.heightCm != null && m.weightKg != null },
  { label: 'Emergency contact', done: Boolean(m.emergencyContact?.name && m.emergencyContact.mobile) },
]

/* ---------------------------------------------------------------- addresses */

export interface AddressInput {
  label: string
  line: string
  area: string
  city: string
  pincode: string
  phone: string
  /** Where it is, when the patient used their current location: the nearest pharmacy is found from it. */
  lat?: number
  lng?: number
}
const addressBody = (a: AddressInput) => ({ ...(a.lat !== undefined && a.lng !== undefined ? { lat: a.lat, lng: a.lng } : {}), label: a.label, line: a.line.trim(), area: a.area.trim(), city: a.city.trim() || null, pincode: a.pincode.trim(), phone: normalizeMobile(a.phone) })

export const addAddress = (a: AddressInput) => api.post<AddressView>('/patient/addresses', addressBody(a))
export const updateAddress = (id: number, a: AddressInput) => api.patch<AddressView>(`/patient/addresses/${id}`, addressBody(a))
export const makeDefaultAddress = (id: number) => api.post(`/patient/addresses/${id}/default`, {})
export const removeAddress = (id: number) => api.del(`/patient/addresses/${id}`)

export interface FoundAddress {
  line: string
  area: string
  city: string
  pincode: string
  formatted: string
  areas?: string[]
}
export const addressAt = (lat: number, lng: number) => api.get<FoundAddress>('/geo/reverse', { lat, lng })
export const addressOfPincode = (pincode: string) => api.get<FoundAddress>(`/geo/pincode/${pincode}`)

/* ---------------------------------------------------------------- preferences & account */

export interface Preferences {
  language: string
  security: { biometricLock: boolean }
  notifications: { appointmentReminders: boolean; prescriptionRefills: boolean; orderUpdates: boolean; offers: boolean }
}
export const getPreferences = () => api.get<Preferences>('/me/preferences')
export const savePreferences = (p: { notifications?: Partial<Preferences['notifications']>; language?: string }) => api.put<Preferences>('/me/preferences', p)

/** Step 1 of deleting the account: a confirmation code by SMS. */
export const requestDeletionCode = () => api.post<{ codeLength: number; resendAfterSeconds: number }>('/patient/me/delete/code', {})
/** A copy of the patient's data (DPDP) as JSON. */
export const exportMyData = () => api.get<Record<string, unknown>>('/patient/me/export')
/** Step 2: erases the account and its records, and signs out everywhere. */
export const deleteAccount = (code: string, reason?: string) => api.post('/patient/me/delete', { code, reason: reason?.trim() || undefined })

export interface ConsentRecord {
  kind: 'health_data' | 'guardian'
  memberName: string | null
  noticeVersion: string | null
  givenAt: string
}
export const listConsents = () => api.get<ConsentRecord[]>('/patient/me/consents')

export interface IdentityCheckView {
  status: 'none' | 'pending' | 'approved' | 'rejected'
  document: IdentityDocument | null
  rejectReason: string | null
  submittedAt: string | null
  reviewedAt: string | null
  /** A child can't be added without an approved check. */
  required: boolean
  /** There is a child in the family and no approved check. */
  needed: boolean
}
export const getIdentityCheck = () => api.get<IdentityCheckView>('/patient/me/identity-check')
/** The server takes an ID only as a PDF, JPG or PNG, within its general upload rules. */
export const getIdentityRules = async (): Promise<UploadRules> => {
  const r = await getUploadRules()
  return { ...r, types: r.types.filter((t) => ['application/pdf', 'image/jpeg', 'image/png'].includes(t)) }
}
export async function submitIdentity(document: IdentityDocument, file: File) {
  const f = await api.upload(file, 'identity_document')
  return api.post<IdentityCheckView>('/patient/me/identity-check', { document, fileId: f.id })
}

export interface Nominee {
  name: string
  relation: string
  mobile: string
  email: string | null
  updatedAt: string
}
export interface NomineeInput {
  name: string
  relation: string
  mobile: string
  email: string
}
export const getNominee = () => api.get<Nominee | null>('/patient/me/nominee')
export const saveNominee = (n: NomineeInput) =>
  api.put<Nominee>('/patient/me/nominee', { name: n.name.trim(), relation: n.relation.trim(), mobile: normalizeMobile(n.mobile), email: n.email.trim() || null })
export const removeNominee = () => api.del('/patient/me/nominee')

/* ---------------------------------------------------------------- records */

export type TimelineType = 'consultation' | 'followup' | 'prescription' | 'report' | 'lab' | 'pharmacy'
export interface TimelineRow {
  type: TimelineType
  title: string
  meta: string
  at: string
  ref: string
}
export const TIMELINE_PAGE = 30
/** The server's own filter (`?type=`), so paging counts only the events shown. */
export type TimelineFilter = 'all' | 'consultations' | 'prescriptions' | 'reports' | 'pharmacy'
export const getTimeline = (memberId: number, page = 1, type: TimelineFilter = 'all') =>
  api.get<{ rows: TimelineRow[]; total: number; page: number }>(`/patient/members/${memberId}/timeline`, { page, limit: TIMELINE_PAGE, type })

/** A doctor who can see (or could see) a member's record: granted by a booking, ending on its own or revoked. */
export interface RecordGrant {
  id: number
  doctor: { code: string; name: string; specialty: string | null }
  grantedAt: string
  expiresAt: string
  revokedAt: string | null
  active: boolean
}
export interface RecordAccess {
  grants: RecordGrant[]
  /** The latest reads of the record (who, what, when), newest first. */
  recentAccess: { by: string; resource: string; at: string }[]
}
/** GET /patient/members/:id/record-access */
export const getRecordAccess = (memberId: number) => api.get<RecordAccess>(`/patient/members/${memberId}/record-access`)
/** The doctors who can see anyone's records in the family now. */
export async function listSharing() {
  const members = await listMembers()
  return (await Promise.all(members.map(async (member) => (await getRecordAccess(member.id)).grants.filter((g) => g.active).map((g) => ({ ...g, member }))))).flat()
}
/** DELETE /patient/record-access/:id: the doctor stops seeing the record (a new booking with them shares it again). */
export const revokeRecordAccess = (grantId: number) => api.del(`/patient/record-access/${grantId}`)

/** One statement about who sees health records, shown on Records and Profile alike. */
export const RECORDS_PRIVACY = 'Only you can see your family’s records. When you book a consultation, that doctor can see the patient’s records for the visit and for a limited time after it; access then ends on its own, or you can end it sooner from Health records → Access.'

export interface RecordCounts {
  prescriptions: number
  reports: number
  consultations: number
  documents: number
}
const total = async (path: string, q: Record<string, string | number>) => (await api.get<{ total: number }>(path, { ...q, limit: 1 })).total
/** The four tiles on the records page, for one member. */
export async function getRecordCounts(memberId: number): Promise<RecordCounts> {
  const [prescriptions, reports, consultations, documents] = await Promise.all([
    total('/patient/prescriptions', { memberId }),
    total('/patient/reports', { memberId }),
    total('/patient/appointments', { scope: 'completed', memberId }),
    total('/patient/documents', { memberId }),
  ])
  return { prescriptions, reports, consultations, documents }
}

export type DocumentKind = 'prescription' | 'report' | 'other'
export interface DocumentRow {
  id: number
  kind: DocumentKind
  title: string
  memberId: number | null
  memberName: string | null
  file: { id: number; name: string; mime: string; sizeBytes: number }
  createdAt: string
}
export const listDocuments = (memberId?: number) => api.get<{ rows: DocumentRow[]; total: number }>('/patient/documents', { memberId, limit: 50 })

/* ---------------------------------------------------------------- the server's public settings */

export interface UploadRules {
  maxMb: number
  types: string[]
}
interface PublicConfig {
  app?: { supportPhone?: string | null; supportEmail?: string | null }
  uploads?: { maxFileSizeMb?: number; allowedTypes?: string[] }
  features?: Record<string, boolean>
  addressAutofill?: boolean
}
/** Used until /config/public answers (the server's defaults). */
export const DEFAULT_UPLOADS: UploadRules = { maxMb: 10, types: ['image/jpeg', 'image/png', 'image/heic', 'application/pdf'] }
let publicConfig: Promise<PublicConfig> | null = null
/** GET /config/public?app=patient, once per page load (a failure is retried next time). */
const getPublicConfig = () =>
  (publicConfig ??= api.get<PublicConfig>('/config/public', { app: 'patient' }).catch((e) => {
    publicConfig = null
    throw e
  }))
/** What the server accepts for uploads (Settings → Uploads): size and file types. */
export const getUploadRules = async (): Promise<UploadRules> => {
  const u = (await getPublicConfig().catch(() => ({}) as PublicConfig)).uploads
  return { maxMb: u?.maxFileSizeMb ?? DEFAULT_UPLOADS.maxMb, types: u?.allowedTypes?.length ? u.allowedTypes : DEFAULT_UPLOADS.types }
}
/**
 * The admin's feature switches (Settings → Features), as the app reads them: a feature is on
 * unless it, or a parent (`pharmacy` for `pharmacy.x`), is switched off. All on if the config can't load.
 */
export const getPatientFeatures = async (): Promise<(key: string) => boolean> => {
  const f = (await getPublicConfig().catch(() => ({}) as PublicConfig)).features ?? {}
  return (key) => key.split('.').every((_, i, parts) => f[parts.slice(0, i + 1).join('.')] !== false)
}
/** Address auto-fill (GET /geo/*) is offered only when the server has Google Maps set up. */
export const getAddressAutofill = async () => (await getPublicConfig().catch(() => ({}) as PublicConfig)).addressAutofill === true
export const getSupportContacts = async () => {
  const a = (await getPublicConfig()).app
  return { phone: a?.supportPhone || null, email: a?.supportEmail || null }
}

const EXT_TYPE: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic', heif: 'image/heic', webp: 'image/webp' }
const TYPE_LABEL: Record<string, string> = { 'application/pdf': 'PDF', 'image/jpeg': 'JPG', 'image/png': 'PNG', 'image/heic': 'HEIC', 'image/webp': 'WebP' }
/** The file's type as the server will see it (browsers often leave HEIC untyped). */
export const fileType = (f: File) => f.type || EXT_TYPE[f.name.split('.').pop()?.toLowerCase() ?? ''] || ''
/** For `<input accept>`: the types and their extensions. */
export const acceptFor = (r: UploadRules) => [...r.types, ...Object.entries(EXT_TYPE).filter(([, t]) => r.types.includes(t)).map(([e]) => `.${e}`)].join(',')
/** "JPG, PNG, HEIC or PDF". */
export const typesLabel = (r: UploadRules) => {
  const l = [...new Set(r.types.map((t) => TYPE_LABEL[t] ?? t))]
  return l.length > 1 ? `${l.slice(0, -1).join(', ')} or ${l[l.length - 1]}` : (l[0] ?? '')
}
/** @deprecated The server's own rules: `getUploadRules()`. */
export const DOC_TYPES = DEFAULT_UPLOADS.types
/** @deprecated The server's own rules: `getUploadRules()`. */
export const DOC_MAX_MB = DEFAULT_UPLOADS.maxMb
/** Null when the server will take the file; otherwise what's wrong, in its words. */
export const uploadError = (f: File, r: UploadRules) =>
  !r.types.includes(fileType(f)) ? `Choose a ${typesLabel(r)} file` : f.size > r.maxMb * 1048576 ? `Files up to ${r.maxMb} MB` : null
/** Uploads the file (POST /files, purpose patient_document), then files it in the records. */
export async function addDocument(file: File, meta: { kind: DocumentKind; title: string; memberId: number }) {
  const f = await api.upload(file, 'patient_document')
  return api.post<DocumentRow>('/patient/documents', { fileId: f.id, kind: meta.kind, title: meta.title.trim(), memberId: meta.memberId })
}
export const deleteDocument = (id: number) => api.del(`/patient/documents/${id}`)
export const documentFile = (fileId: number) => api.file(`/files/${fileId}/content`)

/* ---------------------------------------------------------------- upcoming care (overview) */

export interface LabBookingView {
  code: string
  status: string
  stage: string
  method: 'home_collection' | 'lab_visit' | string
  /** Past its window without the collection starting (operations reschedule it). */
  missed?: boolean
  /** An online booking held until it's paid. */
  paymentRequired?: boolean
  lab: { name: string; locality?: string | null } | null
  slot: { date: string; window: string; startsAt: string } | null
  people: { name: string; tests: { name: string }[] }[]
  bill: { total: number | string }
}
export async function listActiveLabBookings(): Promise<LabBookingView[]> {
  const r = await api.get<{ rows: LabBookingView[] }>('/patient/diagnostics/bookings', { scope: 'active', limit: 10 })
  // A lapsed unpaid hold isn't a booking; one still held for payment is (the patient pays from its page).
  return (r?.rows ?? []).filter((b) => b.status !== 'pending_payment' || b.paymentRequired)
}

/* ---------------------------------------------------------------- KDC+ Plus */

export type BenefitArea = 'consultations' | 'pharmacy' | 'diagnostics'
export interface PlanView {
  code: string
  name: string
  price: number
  months: number
  discountPct: number
  perMonth: number
  gstPct: number
  gst: number
  totalWithGst: number
  tag: string | null
  isBest: boolean
}
export interface SavingsEntry {
  area: BenefitArea
  label: string
  source: string | null
  listed: number
  saved: number
  at: string
}
export interface MembershipView {
  status: 'none' | 'active' | 'expired' | 'cancelled' | 'pending_payment'
  code?: string
  plan?: { code: string; name: string; months: number }
  discountPct?: number
  rates?: Record<BenefitArea, number>
  price?: number
  gst?: number
  total?: number
  startedAt?: string | null
  renewsAt?: string | null
  daysLeft?: number
  autoRenew?: boolean
  holdExpiresAt?: string | null
  cancelledAt?: string | null
  savings?: { total: number; byArea?: Record<BenefitArea, number>; vsPrice?: number; entries: SavingsEntry[] }
  pendingPayment?: MembershipView | null
}

export const getPlans = () => api.get<{ plans: PlanView[]; caps: Record<BenefitArea, number> }>('/public/membership/plans')
export const getMembership = () => api.get<MembershipView>('/patient/membership')
export const setAutoRenew = (autoRenew: boolean) => api.patch('/patient/membership', { autoRenew })
export const endMembership = () => api.post('/patient/membership/end', {})
/** A payment hold for `planCode`: reuses one still waiting for payment for the same plan. */
export async function holdMembership(planCode: string): Promise<{ code: string; total: number }> {
  const current = await getMembership()
  const p = current.pendingPayment
  if (p?.code && p.plan?.code === planCode) return { code: p.code, total: Number(p.total ?? 0) }
  const held = await api.post<MembershipView>('/patient/membership', { planCode })
  return { code: held.code!, total: Number(held.total ?? 0) }
}

export const BENEFITS: { area: BenefitArea; label: string; detail: string }[] = [
  { area: 'consultations', label: 'Consultations', detail: 'Every video and in-person visit' },
  { area: 'pharmacy', label: 'Pharmacy', detail: 'On medicine orders, over the regular price' },
  { area: 'diagnostics', label: 'Diagnostics', detail: 'Lab tests and home sample collection' },
]

/* ---------------------------------------------------------------- notifications */

export interface NotificationRow {
  id: number
  event?: string
  category: string
  title: string
  body: string
  /** `link`/`url`: what a campaign (an offer) points at, when it has one. */
  data: { type?: string; code?: string | null; link?: string | null; url?: string | null } | null
  unread: boolean
  createdAt: string
  group: 'Today' | 'Yesterday' | 'This week' | 'Earlier' | string
}
export const NOTIFICATION_CATEGORIES = ['Appointments', 'Prescriptions', 'Diagnostics', 'Pharmacy', 'Payments', 'Offers', 'System'] as const
export const listNotifications = async () => (await api.get<{ rows: NotificationRow[] }>('/me/notifications', { limit: 100 }))?.rows ?? []
export const unreadCount = () => api.get<{ count?: number; unread?: number } | number>('/me/notifications/unread-count')
/** The unread badge's number, whatever shape the server answers in. */
export const getUnreadCount = async () => {
  const r = await unreadCount()
  return typeof r === 'number' ? r : (r?.unread ?? r?.count ?? 0)
}
export const markNotificationRead = (id: number, read = true) => api.post(`/me/notifications/${id}/read`, { read })
export const markAllNotificationsRead = () => api.post('/me/notifications/read-all', {})
export const deleteNotification = (id: number) => api.del(`/me/notifications/${id}`)

/** The button a notification offers, by what it opens (the app's words). */
export const NOTIFICATION_ACTIONS: Record<string, string> = {
  appointment: 'View appointment',
  consultation: 'View appointment',
  prescription: 'View prescription',
  lab_report: 'View report',
  lab_booking: 'Track booking',
  order: 'Track order',
  payment: 'View payments',
  membership: 'View subscription',
  support_ticket: 'Read the reply',
  waiting_room: 'Join now',
}

/* ---------------------------------------------------------------- help & support */

export interface TicketRow {
  id: string
  subject: string
  category: string
  priority: string
  status: 'open' | 'in_progress' | 'waiting' | 'resolved' | 'closed' | string
  statusText: string
  created: string
  updated: string
}
export interface TicketMessage {
  id: number
  from: 'requester' | 'support' | string
  name: string
  text: string
  attachments: number[]
  at: string
}
export interface TicketDetail extends TicketRow {
  bookingRef: string | null
  thread: TicketMessage[]
}
/** Topics for doctors and agents aren't offered to patients (as in the app). */
const NOT_FOR_PATIENTS = ['Payments & Payouts', 'Verification', 'Sample Collection']
export const ticketCategories = async () => (await api.get<string[]>('/me/support-tickets/categories')).filter((c) => !NOT_FOR_PATIENTS.includes(c))
export const listTickets = (status?: 'open' | 'resolved') => api.get<{ rows: TicketRow[]; total: number }>('/me/support-tickets', { status, limit: 50 })
export const getTicket = (code: string) => api.get<TicketDetail>(`/me/support-tickets/${enc(code)}`)
export const createTicket = (t: { subject: string; category: string; description: string; bookingRef?: string; attachments?: number[] }) => api.post<{ id: string }>('/me/support-tickets', t)
export const replyTicket = (code: string, text: string, attachments?: number[]) => api.post<TicketDetail>(`/me/support-tickets/${enc(code)}/messages`, { text, attachments })
export const resolveTicket = (code: string) => api.post<TicketDetail>(`/me/support-tickets/${enc(code)}/resolve`, {})
export const ticketAttachment = (code: string, fileId: number) => api.file(`/me/support-tickets/${enc(code)}/attachments/${fileId}`)
/** The server's ticket references: KDC-AP-…, KDC-RX-2026-… (prescriptions carry the year), invoice numbers (KDC-2526-000123). */
export const BOOKING_REF = /^KDC-(?:[A-Z]{2}-(?:\d{4}-)?[0-9A-Z]{4,10}|\d{4}-\d{6})$/

export interface Faq {
  id: string
  question: string
  answer: string
  topic: string
}
export const listFaqs = (q?: { topic?: string; q?: string }) => api.get<Faq[]>('/public/faqs', { app: 'patient', ...q })
export interface ArticleSummary {
  id: string
  slug: string
  title: string
  summary: string | null
  readMinutes: number
}
/** What an admin publishes under Content: Help articles and the home banners. */
export const listArticles = async () => (await api.get<{ rows: ArticleSummary[] } | null>('/public/articles', { limit: 10 }))?.rows ?? []
export const getArticle = (slug: string) => api.get<ArticleSummary & { body: string }>(`/public/articles/${enc(slug)}`)
export interface Banner {
  id: string
  title: string
  subtitle: string | null
  link: string
  imageUrl: string | null
}
export const listHomeBanners = async () => (await api.get<Banner[] | null>('/public/banners', { placement: 'home_hero' })) ?? []
export const bannerClicked = (id: string) => api.post(`/public/banners/${enc(id)}/click`)
export const listFaqTopics = () => api.get<{ title: string; articles: number }[]>('/public/faq-topics', { app: 'patient' })

/* ---------------------------------------------------------------- legal pages */

export const LEGAL = [
  { slug: 'terms', label: 'Terms of Use' },
  { slug: 'privacy-policy', label: 'Privacy Policy' },
  { slug: 'refund-policy', label: 'Cancellation & Refund Policy' },
] as const
export interface CmsPage {
  slug: string
  title: string
  updated: string
  sections: { heading: string; body: string }[]
}
export const getPage = (slug: string) => api.get<CmsPage>(`/public/pages/${enc(slug)}`, { app: 'patient' })
