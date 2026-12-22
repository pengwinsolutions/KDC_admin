export type NotificationCategory = 'Verification' | 'Payments' | 'Support' | 'Pharmacy' | 'Diagnostics' | 'Campaigns' | 'System'

export interface AdminNotification {
  id: string
  category: NotificationCategory
  title: string
  body: string
  at: string
  unread: boolean
  /** The exact record it is about, when the panel has a page for it (else its list). */
  href?: string
  /** The registry event (admin.ticket_created…). */
  event?: string
  /** The record's code (KDC-ST-…), shown and searched. */
  code?: string | null
  /** Triage: urgent stands out; actionable rows are in "Needs action". */
  priority?: 'urgent' | 'high' | 'normal'
  actionable?: boolean
}

export type CampaignStatus = 'draft' | 'scheduled' | 'sent' | 'cancelled'

export interface Campaign {
  id: string
  title: string
  body: string
  audience: string
  channel: string
  status: CampaignStatus
  scheduledAt: string
  reached: number
}

export type PublishStatus = 'draft' | 'published' | 'archived'

export interface Banner {
  id: string
  title: string
  placement: string
  link: string
  status: PublishStatus
  startsAt: string
  endsAt: string
  clicks: number
}

export interface Article {
  id: string
  title: string
  category: string
  author: string
  summary: string
  status: PublishStatus
  updatedAt: string
  reads: number
}

/** A legal or help page (privacy policy, terms, …); `id` is "slug:audience". */
export interface CmsPage {
  id: string
  slug: string
  /** The app it's for; "all" unless an app has its own version. */
  audience: 'all' | 'patient' | 'doctor' | 'agent'
  title: string
  sections: { heading: string; body: string }[]
  status: PublishStatus
  updatedAt: string
}

export interface Faq {
  id: string
  question: string
  answer: string
  topic: string
  status: PublishStatus
  updatedAt: string
}

export type TicketStatus = 'open' | 'in_progress' | 'waiting' | 'resolved' | 'closed'
export type TicketPriority = 'Low' | 'Medium' | 'High' | 'Urgent'

export interface TicketMessage {
  id: string
  from: 'requester' | 'support' | 'note'
  name: string
  at: string
  text: string
  /** File ids (purpose ticket_attachment), opened through the ticket's attachment route. */
  attachments?: number[]
}

export interface SupportTicket {
  id: string
  subject: string
  requesterType: 'Patient' | 'Doctor' | 'Agent'
  requesterName: string
  category: string
  priority: TicketPriority
  status: TicketStatus
  assignee?: string
  createdAt: string
  updatedAt: string
  /** The KDC+ reference the requester quoted (appointment, order, membership…), if any. */
  bookingRef?: string
  /** The last day to answer a data-rights request (DPDP: 90 days); null for other tickets and finished ones. */
  dueAt?: string | null
  thread: TicketMessage[]
}

export type BreachStatus = 'open' | 'contained' | 'closed'

/** A personal data breach in the register (DPDP Act, CERT-In directions). `id` is its code. */
export interface Breach {
  id: string
  title: string
  description: string
  occurredAt: string | null
  discoveredAt: string
  location: string | null
  affectedCount: number | null
  likelyImpact: string | null
  mitigation: string | null
  safetySteps: string | null
  cause: string | null
  remedialMeasures: string | null
  status: BreachStatus
  certInReportedAt: string | null
  boardIntimatedAt: string | null
  boardReportedAt: string | null
  peopleNotifiedAt: string | null
  peopleNotified: number
  /** CERT-In: 6 hours after discovery; the Data Protection Board's detailed report: 72 hours. */
  deadlines: { certIn: string; boardReport: string }
  createdAt: string
  updatedAt: string
}
/** Who is told about a breach: every patient, the patients listed, every doctor or every agent. */
export type BreachAudience = 'all' | 'listed' | 'doctors' | 'agents'
/** What can be written; null clears. */
export type BreachInput = Partial<Omit<Breach, 'id' | 'peopleNotifiedAt' | 'peopleNotified' | 'deadlines' | 'createdAt' | 'updatedAt'>>

export type IdentityDocument = 'aadhaar_masked' | 'pan' | 'passport' | 'driving_licence' | 'voter_id'
export const IDENTITY_DOCUMENTS: Record<IdentityDocument, string> = { aadhaar_masked: 'Aadhaar (first 8 digits hidden)', pan: 'PAN card', passport: 'Passport', driving_licence: 'Driving licence', voter_id: 'Voter ID' }

/** A guardian's ID, sent to show that an adult consents for a child. The file is deleted once decided. */
export interface IdentityCheck {
  id: number
  name: string | null
  patientCode: string
  dob: string | null
  document: IdentityDocument
  status: 'pending' | 'approved' | 'rejected'
  rejectReason: string | null
  hasFile: boolean
  submittedAt: string
  reviewedAt: string | null
}

export interface PrivacyChecklist {
  items: { key: string; label: string; done: boolean; detail: string | null }[]
  pendingIdentityChecks: number
}

/** A company that handles patients' data for KDC+. Dates are YYYY-MM-DD. */
export interface DataProcessor {
  id: number
  name: string
  purpose: string
  dataShared: string
  countries: string | null
  inUse: boolean
  contractSignedOn: string | null
  contractEndsOn: string | null
  contractReference: string | null
  updatedAt: string
  /** Worked out by the server from the two dates. */
  contract: 'missing' | 'ended' | 'signed'
}
export type ProcessorInput = Omit<DataProcessor, 'id' | 'updatedAt' | 'contract'>

export interface BackupRun {
  id: number
  status: 'running' | 'ok' | 'failed'
  sizeBytes: number | null
  tableCount: number | null
  rowCount: number | null
  error: string | null
  startedAt: string
  finishedAt: string | null
  verifiedAt: string | null
  /** The file can be downloaded. */
  available: boolean
}

/** A deleted account whose details are still kept for lawful requests. */
export interface RetainedAccount {
  userId: number
  deletedAt: string
  eraseAfter: string
}
export interface OpenedAccount extends RetainedAccount {
  name: string | null
  mobile: string | null
  email: string | null
  createdAt: string
  signIns: { ip: string | null; userAgent: string | null; at: string; lastUsedAt: string | null }[]
}

export type AdminStatus = 'active' | 'invited' | 'disabled'

export interface AdminUser {
  id: string
  name: string
  email: string
  mobile: string
  roleId: string
  status: AdminStatus
  twoFactor: boolean
  /** The hospital a Hospital login adds doctors for. */
  hospital?: string
  lastLoginAt?: string
  /** `custom`: a Super Admin hand-picked this admin's permissions; `role` (or missing): they come from the role. */
  accessSource?: AccessSource
}

export type Permission = 'view' | 'edit' | 'approve'

export interface Role {
  id: string
  name: string
  description: string
  /** The hospital that made this role for its own team; none for KDC+'s roles. */
  hospital?: string
  system?: boolean
  /** Not offered for new logins; people who hold it keep it. */
  retired?: boolean
  permissions: Record<string, Permission[]>
  /** Every permission slug the role grants (`patients.view`…), including modules the role matrix doesn't show. */
  slugs?: string[]
}

export type AccessSource = 'role' | 'custom'

/** One module of the permission catalogue: its view/edit/approve slugs and any extra actions (e.g. `labs.report`). */
export interface PermissionModuleDef {
  key: string
  label: string
  group: string
  grid: Partial<Record<Permission, string>>
  extras: { slug: string; label: string; hint?: string }[]
  /** What the module is (shown under its name in the access matrix). */
  hint?: string
  /** Per-slug explanations (cell tooltips). */
  hints?: Record<string, string>
}

/** What an admin can do, and where it comes from (GET /admin/admin-users/:id/access). */
export interface AdminAccess {
  source: AccessSource
  roles: { slug: string; name: string }[]
  /** Effective permission slugs. */
  permissions: string[]
  /** What their roles grant: what "Reset to role defaults" gives back. */
  rolePermissions: string[]
  superAdmin: boolean
  /** Whether the signed-in admin may change it; when not, why. */
  editable: boolean
  readOnlyReason: string | null
}

export interface SystemSettings extends ExtraSettings {
  id: string
  companyName: string
  supportEmail: string
  supportPhone: string
  gstin: string
  timezone: string
  platformFee: number
  cancellationHours: number
  videoMinutes: number
  audioMinutes: number
  clinicMinutes: number
  defaultCommission: number
  tdsRate: number
  tdsThreshold: number
  payoutCycle: string
  gstOnPlatformFee: number
  /** KDC+ Plus members book consultations free (Settings → healthcare.memberFreeConsultations). */
  memberFreeConsultations: boolean
  sessionTimeoutMin: number
  enforce2fa: boolean
  ipAllowlist: string
  notifyPush: boolean
  notifyEmail: boolean
  notifySms: boolean
  notifyWhatsapp: boolean
  maintenanceMode: boolean
  /** Where new uploads are stored (server setting uploads.storageProvider). Its credentials are under Integrations → File storage. */
  storageProvider: 'storage.local' | 'storage.s3'
}

/** Server settings shown as they are stored (one field per server value; see EXTRA_PATHS in services/live/settings.service.ts). */
export interface ExtraSettings {
  appName: string
  websiteUrl: string
  logoUrl: string
  maintenanceMessage: string
  minAppPatient: string
  minAppDoctor: string
  minAppAgent: string
  otpLengthPatient: number
  otpLengthDoctor: number
  otpLengthAgent: number
  otpLengthAdmin: number
  otpTtlSeconds: number
  otpMaxAttempts: number
  otpResendSeconds: number
  otpMaxSendsPerHour: number
  passwordMinLength: number
  passwordMaxFailedAttempts: number
  passwordLockMinutes: number
  sessionPatientMin: number
  sessionDoctorMin: number
  sessionAgentMin: number
  refreshPatientDays: number
  refreshDoctorDays: number
  refreshAgentDays: number
  refreshAdminDays: number
  doctorChallengeMinutes: number
  lateCancelFeePercent: number
  bookingHorizonDays: number
  slotHoldMinutes: number
  paymentHoldMinutes: number
  noShowAfterMinutes: number
  waitingRoomOpensMinutes: number
  doctorLateRefundMinutes: number
  freeFollowUpDays: number
  recordAccessDays: number
  prescriptionValidityDays: number
  doctorFeeMin: number
  doctorFeeMax: number
  membershipGst: number
  payoutWeekday: string
  payoutClearanceHours: number
  pharmacyDeliveryFee: number
  pharmacyFreeDeliveryAbove: number
  pharmacyAcceptMinutes: number
  pharmacyPackLeadMinutes: number
  pharmacyAutoRoute: boolean
  /** pickup: patients collect medicine orders at the store (no delivery fee); delivery: sent to their address. */
  pharmacyFulfilment: 'pickup' | 'delivery'
  pharmacyCommission: number
  homeCollectionFee: number
  labVisitDiscount: number
  /** Alert operations when a field agent holds more cash than this (₹); 0 = off. */
  agentCashAlertAbove: number
  diagnosticsCommission: number
  verificationSlaHours: number
  verifyRegistration: boolean
  verifyQualification: boolean
  verifyPhoto: boolean
  verifyGovernmentId: boolean
  maxFileSizeMb: number
  uploadJpeg: boolean
  uploadPng: boolean
  uploadHeic: boolean
  uploadWebp: boolean
  uploadPdf: boolean
  officerName: string
  officerEmail: string
  officerPhone: string
  cin: string
  jurisdictionCity: string
  guardianIdRequired: boolean
  deletedAccountDays: number
  /** Blank: kept for good. */
  clinicalYears: string
  retentionApprovedOn: string
  backupsEnabled: boolean
  backupKeepDays: number
  incidentLead: string
  breachPlanApprovedOn: string
  breachPlanRehearsedOn: string
}

export interface AuditEntry {
  id: string
  at: string
  actor: string
  action: string
  entity: string
}

export interface ScheduledReport {
  id: string
  name: string
  /** Which report is sent (a key from the report catalogue) and its display name. */
  kind?: string
  report?: string
  frequency: string
  recipients: string
  nextRun: string
  /** Paused schedules don't run until resumed. */
  status?: 'active' | 'paused'
  lastRun?: string | null
  lastStatus?: string | null
  lastError?: string | null
}

/** What can change on a schedule (each optional). */
export interface ScheduledReportPatch {
  name?: string
  kind?: string
  frequency?: string
  recipients?: string
  status?: 'active' | 'paused'
}

/** A third-party provider (payments, calls, push, SMS, email, maps, storage) and its saved settings. Secret values never reach the panel. */
export type IntegrationStatus = 'unconfigured' | 'unverified' | 'valid' | 'invalid'
export interface IntegrationCheck {
  name: string
  ok: boolean
  message: string
}
export interface Integration {
  key: string
  category: 'sms' | 'email' | 'push' | 'maps' | 'payments' | 'storage' | 'video' | 'ai'
  label: string
  enabled: boolean
  status: IntegrationStatus
  config: Record<string, unknown>
  /** Whether each secret is set, and a masked preview (••••abcd). */
  secrets: Record<string, { set: boolean; preview: string | null }>
  liveCheck: boolean
  note: string | null
  lastCheckedAt: string | null
  lastCheckResult: { ok: boolean; checks: IntegrationCheck[] } | null
  secretsRotatedAt: string | null
  updatedAt: string | null
}
export interface IntegrationUpdate {
  enabled?: boolean
  config?: Record<string, unknown>
  /** A value replaces, null removes, absent keeps. */
  secrets?: Record<string, string | null>
}
export interface IntegrationTestResult {
  ok: boolean
  status: IntegrationStatus
  verifiedWithProvider: boolean
  checks: IntegrationCheck[]
}
export interface FeatureFlag {
  key: string
  description: string
  apps: string[]
  enabled: boolean
  defaultEnabled: boolean
  updatedAt: string | null
}
