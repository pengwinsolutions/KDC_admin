import type { Paged } from './common'
export type Gender = 'Male' | 'Female'
export type ConsultMode = 'video' | 'audio' | 'clinic'

export type PatientStatus = 'active' | 'inactive' | 'suspended'

export interface FamilyMember {
  name: string
  relation: string
  age: number
  gender: Gender
  blood: string
}

export interface Patient {
  id: string
  name: string
  age: number
  gender: Gender
  blood: string
  mobile: string
  email: string
  city: string
  /** State or union territory chosen at registration. */
  state?: string
  /** Mobile operator chosen at registration: jio, airtel, vi, bsnl or other. */
  mobileNetwork?: string
  conditions: string[]
  allergies: string[]
  family: FamilyMember[]
  registeredAt: string
  lastActiveAt: string
  consults: number
  status: PatientStatus
  isMember: boolean
  suspendReason?: string
  /** Operations-console fields (Admin → Patients). Optional: other screens build patients without them. */
  /** The patient code shown to support (KP7Q2M9XD); the panel id is the account id in live mode. */
  code?: string
  /** Paid minus refunded, every purpose (₹). */
  lifetimeValue?: number
  memberPlan?: string | null
  /** Latest of sign-in, appointment, pharmacy order and lab booking. */
  lastActivityAt?: string | null
  lastLoginAt?: string | null
  /** True when `mobile` and `email` are masked (list rows); reveal with revealPatientContact (audited). */
  contactMasked?: boolean
  familyCount?: number
  appointmentCount?: number
  orderCount?: number
  labBookingCount?: number
  profileCompleted?: boolean
}

export interface PatientStats {
  total: number
  newThisMonth: number
  newLastMonth: number
  active30d: number
  members: number
  suspended: number
}

export interface PatientMedical {
  /** The family member's id (edits go to /admin/patients/:id/members/:memberId). */
  memberId?: string
  dob?: string
  name: string
  relation: string
  isSelf: boolean
  age: number
  gender: string
  blood: string
  heightCm: number | null
  weightKg: number | null
  allergies: string[]
  conditions: string[]
  medications: string[]
  surgeries: string[]
  emergencyContact: { name: string; relation: string; mobile: string } | null
}

export interface PatientAddress {
  id: string
  label: string
  line: string
  area: string
  city: string
  pincode: string
  phone: string
  isDefault: boolean
}

/** Support's edits to a patient's family, medical details and addresses (the patient app's rules). */
export interface PatientMemberInput {
  relation?: string
  name?: string
  dob?: string
  gender?: string
  /** Their parent or guardian agreed to KDC+ storing the record (under 18s). */
  guardianConsent?: true
}
export interface PatientMedicalInput {
  bloodGroup?: string | null
  heightCm?: number | null
  weightKg?: number | null
  allergies?: string[]
  conditions?: string[]
  medications?: string[]
  surgeries?: string[]
}
export interface PatientAddressInput {
  label?: string
  line?: string
  area?: string
  city?: string | null
  pincode?: string
  phone?: string
}

export interface PatientDetail extends Patient {
  /** The account holder's date of birth (YYYY-MM-DD), when their profile has one. */
  dob?: string | null
  /** Each member's medical information, account holder first. */
  medical: PatientMedical[]
  addresses: PatientAddress[]
  consentAt: string | null
  documentCount: number
  noteCount: number
  membership: { code: string; plan: string; status: string; startedAt: string | null; renewsAt: string | null; autoRenew: boolean } | null
  access: { lastLoginAt: string | null; devices: number; activeSessions: number; lastIp: string | null; lastSeenAt: string | null; lastDevice: string | null } | null
}

export interface PatientTimelineEntry {
  id: string
  source: 'audit' | 'lifecycle'
  action: string
  label: string
  at: string
  actor: { name: string | null; type: string } | null
  ip: string | null
  changes: Record<string, unknown> | null
}

export interface PatientNote {
  id: string
  body: string
  pinned: boolean
  author: string | null
  createdAt: string
}

export interface PatientDocument {
  id: string
  title: string
  kind: string
  memberName: string | null
  fileId: string
  fileName: string
  mime: string
  sizeBytes: number
  createdAt: string
}

export interface PatientBulkResult {
  done: string[]
  failed: { id: string; message: string }[]
}

export type DoctorStatus = 'active' | 'on_leave' | 'suspended' | 'inactive'

export interface BankDetails {
  name: string
  holder: string
  account: string
  ifsc: string
}

export interface Doctor {
  id: string
  name: string
  qualification: string
  specialty: string
  experience: number
  rating: number
  reviews: number
  languages: string[]
  hospital: string
  city: string
  locality: string
  gender: Gender
  regNo: string
  council: string
  mobile: string
  email: string
  fees: Record<ConsultMode, number>
  consults: number
  commissionPct: number
  availableToday: boolean
  status: DoctorStatus
  joinedAt: string
  verifiedAt: string
  bank: BankDetails
  about: string
  statusReason?: string
  isApollo?: boolean
}

export type ApplicationStatus = 'submitted' | 'in_review' | 'docs_requested' | 'ready' | 'approved' | 'rejected'
export type DocumentState = 'pending' | 'verified' | 'rejected' | 'missing'
export type CouncilCheck = 'not_run' | 'matched' | 'mismatch'

export interface ApplicationDocument {
  id: string
  label: string
  file: string
  size: string
  state: DocumentState
  note?: string
  required: boolean
  /** Live: the uploaded file's id (GET /files/:id/content) and type, for the viewer. */
  fileId?: number
  mime?: string
}

export interface ApplicationQualification {
  id: string
  degree: string
  org: string
  years: string
  state: DocumentState
  note?: string
}

export interface Decision {
  outcome: 'approved' | 'rejected'
  reason: string
  note?: string
  by: string
  at: string
}

export interface DoctorApplication {
  id: string
  /** Live: the doctor's user id (for PATCH /admin/doctors/:id). */
  doctorUserId?: string
  /** An Apollo doctor (set on review or on the profile). */
  isApollo?: boolean
  /** The doctor's KDC+ code (live), shown under the name. */
  doctorCode?: string
  name: string
  gender: Gender
  specialty: string
  qualification: string
  experience: number
  mobile: string
  email: string
  city: string
  locality: string
  hospital: string
  clinicAddress?: string
  regNo: string
  council: string
  languages: string[]
  fees: Record<ConsultMode, number>
  submittedAt: string
  slaDueAt: string
  status: ApplicationStatus
  reviewer?: string
  documents: ApplicationDocument[]
  qualifications: ApplicationQualification[]
  councilCheck: CouncilCheck
  decision?: Decision
  linkedDoctorId?: string
  /** Live: which consultation types the doctor offers (mode on and a fee set); fees of the others are not shown. */
  offered?: Partial<Record<ConsultMode, boolean>>
  /** The message sent with the last "Request documents", while the application waits on the doctor. */
  requestMessage?: string | null
  /** What the reviewer recorded with the council register check. */
  councilNote?: string | null
  /** Earlier applications from the same doctor, newest first. */
  history?: { id: string; status: string; submittedAt: string; outcome: string | null; reason: string | null; decidedAt: string | null }[]
}

/* Admin → Doctors (operations console). The `Doctor` type above is the demo seed's record. */

export type DoctorDuty = 'on_duty' | 'offline' | 'on_leave'
export type DoctorVerificationStatus = 'draft' | 'submitted' | 'in_review' | 'docs_requested' | 'ready' | 'approved' | 'rejected'
export type DoctorPractice = DoctorStatus | 'applicant'

export interface DoctorCommission {
  /** The doctor's own rate, or null when a rule or the default applies. */
  override: number | null
  effective: number
  source: 'override' | 'doctor_rule' | 'specialty_rule' | 'default'
}

export interface DoctorRow {
  id: string
  code: string
  name: string
  specialty: string
  qualification: string
  experience: number | null
  city: string
  locality: string
  hospital: string
  regNo: string
  council: string
  /** Masked on list rows; revealDoctorContact shows them (audited). */
  mobile: string
  email: string
  contactMasked: boolean
  /** null: not offered. */
  fees: Record<ConsultMode, number | null>
  modes: Record<ConsultMode, boolean>
  commission: DoctorCommission
  /** An Apollo doctor: shown on their own card in the patient apps. */
  isApollo?: boolean
  rating: number
  reviews: number
  consults: number
  consults30d: number
  /** Percentages of appointments due in the window that ended; null with none. */
  cancellationRate90d: number | null
  noShowRate90d: number | null
  noShowRate30d: number | null
  status: DoctorPractice
  statusReason?: string
  verificationStatus: DoctorVerificationStatus
  /** Why the patient app doesn't list the doctor; empty (or absent on older servers) when it does. */
  hiddenReasons?: string[]
  /** The sign-in account: pending (never set a password), active, blocked by an admin, or deactivated by the doctor. Absent in the demo. */
  accountStatus?: 'pending' | 'active' | 'blocked' | 'deactivated'
  duty: DoctorDuty
  onDuty: boolean
  nextSlotAt: string | null
  /** null without the finance permission (payouts.view). */
  earnings30d: { gross: number; net: number } | null
  pendingPayout: number | null
  verifiedAt: string | null
  lastActiveAt: string | null
  joinedAt: string
}

export interface DoctorQualificationRow {
  id: string
  degree: string
  institution: string
  yearFrom: number
  yearTo: number | null
  state: string
  note: string | null
}

export interface DoctorDocumentRow {
  type: string
  label: string
  required: boolean
  state: 'missing' | 'review' | 'verified' | 'rejected'
  note: string | null
  file: { id: string; name: string; sizeBytes: number; mime: string } | null
  reviewedAt: string | null
}

export interface DoctorDetail extends DoctorRow {
  title: string | null
  gender: string
  subSpecialty: string | null
  specialtyId: number | null
  languages: string[]
  about: string
  freeFollowUp: boolean
  clinic: { name: string | null; address: string | null; pincode: string | null; phone: string | null }
  slotMinutes: number
  qualifications: DoctorQualificationRow[]
  noteCount: number
  /** The newest verification application, for "View in verification". */
  application: { id: string; status: string; submittedAt: string; slaDueAt: string; decidedAt: string | null } | null
}

export interface DoctorStats {
  total: number
  active: number
  onDutyNow: number
  onLeave: number
  suspended: number
  awaitingVerification: number
  readyForDecision: number
  newThisMonth: number
  newLastMonth: number
  avgRating: number | null
  reviews: number
  consultsToday: number
  completedToday: number
}

export interface DoctorPerformanceWindow {
  days: number
  ended: number
  completed: number
  cancelled: number
  cancelledBy: Record<'patient' | 'doctor' | 'admin' | 'system', number>
  noShows: number
  cancellationRate: number | null
  noShowRate: number | null
  avgDurationMinutes: number | null
  ratings: number
  avgRating: number | null
}

export interface DoctorPerformance {
  windows: { d30: DoctorPerformanceWindow; d90: DoctorPerformanceWindow }
  months: { month: string; consults: number; noShows: number; cancelled: number; ratings: number; avgRating: number | null }[]
}

export interface DoctorFinance {
  commission: DoctorCommission
  months: { month: string; consults: number; gross: number; commission: number; net: number; tds: number; paidOut: number }[]
  totals: { gross: number; commission: number; net: number; tds: number; paidOut: number }
  pending: { available: number; clearing: number; total: number }
  payouts: { code: string; cycle: string; consults: number; gross: number; commission: number; tds: number; net: number; status: string; bank: string | null; utr: string | null; paidAt: string | null; failureReason: string | null }[]
  bank: { bankName: string; holder: string; account: string; ifsc: string; branch: string | null; type: string; status: string; failureReason: string | null; pan: string; verifiedAt: string | null; submittedAt: string } | null
}

export interface DoctorBlock {
  id: string
  reason: string
  fromDate: string
  toDate: string
  allDay: boolean
  startTime: string | null
  endTime: string | null
  note: string | null
}

/** PUT /admin/doctors/:id/schedule: the whole week (days left out, or with no sessions, are off). */
export interface DoctorScheduleInput {
  slotMinutes: number
  breakFrom: string | null
  breakTo: string | null
  days: { weekday: number; sessions: { from: string; to: string }[]; modes: ConsultMode[] }[]
}

export interface DoctorTimeOffInput {
  reason: 'personal' | 'meeting' | 'leave' | 'emergency' | 'other'
  fromDate: string
  toDate: string
  allDay: boolean
  startTime?: string
  endTime?: string
  note?: string
}

export interface DoctorScheduleSummary {
  slotMinutes: number
  breakFrom: string | null
  breakTo: string | null
  onDuty: boolean
  days: { weekday: number; on: boolean; sessions: { from: string; to: string }[]; modes: ConsultMode[] }[]
  weeklyHours: number
  upcomingBlocks: DoctorBlock[]
  recentBlocks: DoctorBlock[]
  week: { date: string; weekday: number; free: number; taken: number; blocked: boolean; firstFree: string | null }[]
  nextSlots: { startsAt: string; time: string; date: string }[]
}

export interface DoctorReview {
  id: string
  rating: number
  tags: string[]
  note: string | null
  published: boolean
  appointmentCode: string
  mode: string
  createdAt: string
}

export interface DoctorReviews extends Paged<DoctorReview> {
  distribution: Record<'1' | '2' | '3' | '4' | '5', number>
  average: number | null
  count: number
  published: number
}

export interface DoctorVerificationRecord {
  status: DoctorVerificationStatus
  verifiedAt: string | null
  documents: DoctorDocumentRow[]
  qualifications: DoctorQualificationRow[]
  cycles: { id: string; status: string; submittedAt: string; slaDueAt: string; reviewer: string | null; councilCheck: string; councilNote: string | null; requestMessage: string | null; outcome: string | null; reason: string | null; decidedBy: string | null; decidedAt: string | null }[]
}

export type DoctorBulkAction = 'suspend' | 'reactivate' | 'set_commission'
