import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { allPages, listQuery, mapPage, pagedList } from '@/lib/api/list'
import { can } from '@/store/session.store'
import type { AuditEntry, ExtraSettings, ListParams, Paged, SystemSettings } from '@/types'

/**
 * The panel's one SystemSettings record is assembled from the server's sections
 * (general, auth, notifications, healthcare, uploads, privacy). Saving a panel section patches the
 * server sections it maps to; the server validates each section as a whole.
 * Integrations (secrets) are not part of this record and are never sent back.
 */

interface Sections {
  general: { legalName: string; supportEmail: string; supportPhone: string; gstin: string | null; timezone: string; maintenance: { enabled: boolean; message: string } }
  auth: { session: { accessTtlMinutes: { admin: number } } }
  notifications: { channels: { push: boolean; sms: boolean; email: boolean } }
  uploads: { storageProvider: SystemSettings['storageProvider'] }
  healthcare: {
    platformFee: number
    memberFreeConsultations: boolean
    freeCancelMinutes: number
    consultMinutes: { video: number; audio: number; clinic: number }
    commissionPercent: { consultation: number }
    tds: { percent: number; annualThreshold: number }
    gstPercent: { platformFee: number }
    payout: { cycle: 'weekly' | 'fortnightly' | 'monthly' }
  }
}

/**
 * The rest of the server's settings, each shown as stored: [section, dotted path], plus a list item
 * for settings that are lists (each item is one switch: on = in the list). How: 'number' for selects
 * that hold numbers, 'nullable' for text where blank means none, 'nullable-number' for both.
 */
type ServerPath = readonly [section: keyof Sections | 'privacy', path: string, item?: string, how?: 'number' | 'nullable' | 'nullable-number']
export const EXTRA_PATHS: Record<keyof ExtraSettings, ServerPath> = {
  appName: ['general', 'appName'],
  websiteUrl: ['general', 'websiteUrl'],
  logoUrl: ['general', 'logoUrl', undefined, 'nullable'],
  maintenanceMessage: ['general', 'maintenance.message'],
  minAppPatient: ['general', 'minAppVersion.patient'],
  minAppDoctor: ['general', 'minAppVersion.doctor'],
  minAppAgent: ['general', 'minAppVersion.agent'],
  otpLengthPatient: ['auth', 'otp.length.patient'],
  otpLengthDoctor: ['auth', 'otp.length.doctor'],
  otpLengthAgent: ['auth', 'otp.length.agent'],
  otpLengthAdmin: ['auth', 'otp.length.admin'],
  otpTtlSeconds: ['auth', 'otp.ttlSeconds'],
  otpMaxAttempts: ['auth', 'otp.maxAttempts'],
  otpResendSeconds: ['auth', 'otp.resendSeconds'],
  otpMaxSendsPerHour: ['auth', 'otp.maxSendsPerHour'],
  passwordMinLength: ['auth', 'password.minLength'],
  passwordMaxFailedAttempts: ['auth', 'password.maxFailedAttempts'],
  passwordLockMinutes: ['auth', 'password.lockMinutes'],
  sessionPatientMin: ['auth', 'session.accessTtlMinutes.patient'],
  sessionDoctorMin: ['auth', 'session.accessTtlMinutes.doctor'],
  sessionAgentMin: ['auth', 'session.accessTtlMinutes.agent'],
  refreshPatientDays: ['auth', 'session.refreshTtlDays.patient'],
  refreshDoctorDays: ['auth', 'session.refreshTtlDays.doctor'],
  refreshAgentDays: ['auth', 'session.refreshTtlDays.agent'],
  refreshAdminDays: ['auth', 'session.refreshTtlDays.admin'],
  doctorChallengeMinutes: ['auth', 'doctorChallengeMinutes'],
  lateCancelFeePercent: ['healthcare', 'lateCancelFeePercent'],
  bookingHorizonDays: ['healthcare', 'bookingHorizonDays'],
  slotHoldMinutes: ['healthcare', 'slotHoldMinutes'],
  paymentHoldMinutes: ['healthcare', 'paymentHoldMinutes'],
  noShowAfterMinutes: ['healthcare', 'noShowAfterMinutes'],
  waitingRoomOpensMinutes: ['healthcare', 'waitingRoomOpensMinutes'],
  doctorLateRefundMinutes: ['healthcare', 'doctorLateRefundMinutes'],
  freeFollowUpDays: ['healthcare', 'freeFollowUpDays'],
  recordAccessDays: ['healthcare', 'recordAccessDays'],
  prescriptionValidityDays: ['healthcare', 'prescriptionValidityDays'],
  doctorFeeMin: ['healthcare', 'doctorFee.min'],
  doctorFeeMax: ['healthcare', 'doctorFee.max'],
  membershipGst: ['healthcare', 'gstPercent.membership'],
  payoutWeekday: ['healthcare', 'payout.weekday', undefined, 'number'],
  payoutClearanceHours: ['healthcare', 'payout.clearanceHours'],
  pharmacyDeliveryFee: ['healthcare', 'pharmacyDeliveryFee'],
  pharmacyFreeDeliveryAbove: ['healthcare', 'pharmacyFreeDeliveryAbove'],
  pharmacyAcceptMinutes: ['healthcare', 'pharmacySla.acceptMinutes'],
  pharmacyPackLeadMinutes: ['healthcare', 'pharmacySla.packLeadMinutes'],
  pharmacyAutoRoute: ['healthcare', 'pharmacyAutoRoute'],
  pharmacyFulfilment: ['healthcare', 'pharmacyFulfilment'],
  pharmacyCommission: ['healthcare', 'commissionPercent.pharmacy'],
  homeCollectionFee: ['healthcare', 'homeCollectionFee'],
  labVisitDiscount: ['healthcare', 'labVisitDiscount'],
  agentCashAlertAbove: ['healthcare', 'agentCashAlertAbove'],
  diagnosticsCommission: ['healthcare', 'commissionPercent.diagnostics'],
  verificationSlaHours: ['healthcare', 'verification.slaHours'],
  verifyRegistration: ['healthcare', 'verification.requiredDocuments', 'registration'],
  verifyQualification: ['healthcare', 'verification.requiredDocuments', 'qualification'],
  verifyPhoto: ['healthcare', 'verification.requiredDocuments', 'photo'],
  verifyGovernmentId: ['healthcare', 'verification.requiredDocuments', 'government_id'],
  maxFileSizeMb: ['uploads', 'maxFileSizeMb'],
  uploadJpeg: ['uploads', 'allowedTypes', 'image/jpeg'],
  uploadPng: ['uploads', 'allowedTypes', 'image/png'],
  uploadHeic: ['uploads', 'allowedTypes', 'image/heic'],
  uploadWebp: ['uploads', 'allowedTypes', 'image/webp'],
  uploadPdf: ['uploads', 'allowedTypes', 'application/pdf'],
  officerName: ['privacy', 'grievanceOfficer.name', undefined, 'nullable'],
  officerEmail: ['privacy', 'grievanceOfficer.email', undefined, 'nullable'],
  officerPhone: ['privacy', 'grievanceOfficer.phone', undefined, 'nullable'],
  cin: ['privacy', 'cin', undefined, 'nullable'],
  jurisdictionCity: ['privacy', 'jurisdictionCity', undefined, 'nullable'],
  guardianIdRequired: ['privacy', 'guardianIdRequired'],
  deletedAccountDays: ['privacy', 'retention.deletedAccountDays'],
  clinicalYears: ['privacy', 'retention.clinicalYears', undefined, 'nullable-number'],
  retentionApprovedOn: ['privacy', 'retention.approvedOn', undefined, 'nullable'],
  backupsEnabled: ['privacy', 'backups.enabled'],
  backupKeepDays: ['privacy', 'backups.keepDays'],
  incidentLead: ['privacy', 'breachPlan.incidentLead', undefined, 'nullable'],
  breachPlanApprovedOn: ['privacy', 'breachPlan.approvedOn', undefined, 'nullable'],
  breachPlanRehearsedOn: ['privacy', 'breachPlan.rehearsedOn', undefined, 'nullable'],
}

const dig = (root: unknown, path: string): unknown => path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], root)
/** { a: { b: v } } for path 'a.b', merged into `into`. */
function setPath(into: Record<string, unknown>, path: string, value: unknown) {
  const keys = path.split('.')
  let node = into
  for (const k of keys.slice(0, -1)) node = (node[k] ??= {}) as Record<string, unknown>
  node[keys.at(-1)!] = value
}

export function readExtra(sections: Record<string, unknown>): ExtraSettings {
  const out: Record<string, unknown> = {}
  for (const [field, [section, path, item, how]] of Object.entries(EXTRA_PATHS)) {
    const value = dig(sections[section], path)
    out[field] = item ? Array.isArray(value) && value.includes(item) : typeof value === 'number' && how ? String(value) : (value ?? '')
  }
  return out as unknown as ExtraSettings
}

/** The server patches for the extra fields in `input`. A list is sent whole, from the switches given for it. */
export function extraPatches(input: Partial<SystemSettings>, add: (section: string, patch: Record<string, unknown>) => void) {
  const lists = new Map<string, { section: string; path: string; items: string[] }>()
  for (const [field, [section, path, item, how]] of Object.entries(EXTRA_PATHS)) {
    const value = input[field as keyof ExtraSettings]
    if (value === undefined) continue
    if (item) {
      const list = lists.get(`${section}:${path}`) ?? { section, path, items: [] }
      if (value) list.items.push(item)
      lists.set(`${section}:${path}`, list)
      continue
    }
    const patch: Record<string, unknown> = {}
    setPath(patch, path, how?.startsWith('nullable') && !String(value).trim() ? null : how?.endsWith('number') ? Number(value) : value)
    add(section, patch)
  }
  for (const { section, path, items } of lists.values()) {
    const patch: Record<string, unknown> = {}
    setPath(patch, path, items)
    add(section, patch)
  }
}

/** The panel's time zone picker shows "Asia/Kolkata (IST)". */
const IST = 'Asia/Kolkata'
const zoneLabel = (tz: string) => (tz === IST ? 'Asia/Kolkata (IST)' : tz)
const zoneValue = (label: string) => label.replace(/\s*\(.*\)\s*$/, '').trim()
const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** GET /admin/settings. IP allow-lists, enforced two-factor and WhatsApp aren't server settings yet: shown as off. */
export async function getSettings(): Promise<SystemSettings> {
  const list = await api.get<{ section: keyof Sections; value: unknown }[]>('/admin/settings')
  const s = Object.fromEntries(list.map((x) => [x.section, x.value])) as unknown as Sections
  return {
    ...readExtra(s as unknown as Record<string, unknown>),
    id: 'settings',
    companyName: s.general.legalName,
    supportEmail: s.general.supportEmail,
    supportPhone: s.general.supportPhone,
    gstin: s.general.gstin ?? '',
    timezone: zoneLabel(s.general.timezone),
    platformFee: s.healthcare.platformFee,
    cancellationHours: Math.round((s.healthcare.freeCancelMinutes / 60) * 100) / 100,
    videoMinutes: s.healthcare.consultMinutes.video,
    audioMinutes: s.healthcare.consultMinutes.audio,
    clinicMinutes: s.healthcare.consultMinutes.clinic,
    defaultCommission: s.healthcare.commissionPercent.consultation,
    tdsRate: s.healthcare.tds.percent,
    tdsThreshold: s.healthcare.tds.annualThreshold,
    payoutCycle: title(s.healthcare.payout.cycle),
    gstOnPlatformFee: s.healthcare.gstPercent.platformFee,
    memberFreeConsultations: s.healthcare.memberFreeConsultations,
    sessionTimeoutMin: s.auth.session.accessTtlMinutes.admin,
    enforce2fa: false,
    ipAllowlist: '',
    notifyPush: s.notifications.channels.push,
    notifyEmail: s.notifications.channels.email,
    notifySms: s.notifications.channels.sms,
    notifyWhatsapp: false,
    maintenanceMode: s.general.maintenance.enabled,
    storageProvider: s.uploads?.storageProvider ?? 'storage.local',
  }
}

const has = (input: Partial<SystemSettings>, k: keyof SystemSettings) => input[k] !== undefined
const num = (v: unknown) => Number(v)

/**
 * PATCH /admin/settings/:section for each server section the panel section
 * touches (`section` is the panel section's title). Unsupported switches are
 * refused before anything is saved.
 */
export async function updateSettings(input: Partial<SystemSettings>, section: string): Promise<SystemSettings> {
  if (input.ipAllowlist?.trim()) throw new ApiError('An IP allow-list is not available yet.', 501, { ipAllowlist: ['Not available yet'] })
  if (input.enforce2fa) throw new ApiError('Two-factor sign-in is switched on per admin (Admin users), not for everyone at once. Not available yet.', 501, { enforce2fa: ['Not available yet'] })
  if (input.notifyWhatsapp) throw new ApiError('WhatsApp messages are not available yet.', 501, { notifyWhatsapp: ['Not available yet'] })

  const patches: Partial<Record<keyof Sections, Record<string, unknown>>> = {}
  // Deep: several fields of one server object (e.g. otp.length.*) can come from one form.
  const merge = (into: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> => {
    for (const [k, v] of Object.entries(patch)) into[k] = v && typeof v === 'object' && !Array.isArray(v) && into[k] && typeof into[k] === 'object' ? merge(into[k] as Record<string, unknown>, v as Record<string, unknown>) : v
    return into
  }
  const add = (s: keyof Sections, patch: Record<string, unknown>) => (patches[s] = merge(patches[s] ?? {}, patch))

  if (has(input, 'companyName')) add('general', { legalName: input.companyName })
  if (has(input, 'supportEmail')) add('general', { supportEmail: input.supportEmail })
  if (has(input, 'supportPhone')) add('general', { supportPhone: input.supportPhone })
  if (has(input, 'gstin')) add('general', { gstin: input.gstin?.trim() ? input.gstin.trim().toUpperCase() : null })
  if (has(input, 'timezone')) add('general', { timezone: zoneValue(input.timezone!) })
  if (has(input, 'maintenanceMode')) add('general', { maintenance: { enabled: Boolean(input.maintenanceMode) } })

  if (has(input, 'platformFee')) add('healthcare', { platformFee: num(input.platformFee) })
  if (has(input, 'cancellationHours')) add('healthcare', { freeCancelMinutes: Math.round(num(input.cancellationHours) * 60) })
  if (has(input, 'videoMinutes') || has(input, 'audioMinutes') || has(input, 'clinicMinutes')) {
    const consultMinutes: Record<string, number> = {}
    if (has(input, 'videoMinutes')) consultMinutes.video = num(input.videoMinutes)
    if (has(input, 'audioMinutes')) consultMinutes.audio = num(input.audioMinutes)
    if (has(input, 'clinicMinutes')) consultMinutes.clinic = num(input.clinicMinutes)
    add('healthcare', { consultMinutes })
  }
  if (has(input, 'defaultCommission')) add('healthcare', { commissionPercent: { consultation: num(input.defaultCommission) } })
  if (has(input, 'tdsRate') || has(input, 'tdsThreshold')) {
    add('healthcare', { tds: { ...(has(input, 'tdsRate') ? { percent: num(input.tdsRate) } : {}), ...(has(input, 'tdsThreshold') ? { annualThreshold: num(input.tdsThreshold) } : {}) } })
  }
  if (has(input, 'memberFreeConsultations')) add('healthcare', { memberFreeConsultations: Boolean(input.memberFreeConsultations) })
  if (has(input, 'gstOnPlatformFee')) add('healthcare', { gstPercent: { platformFee: num(input.gstOnPlatformFee) } })
  if (has(input, 'payoutCycle')) add('healthcare', { payout: { cycle: String(input.payoutCycle).toLowerCase() } })

  if (has(input, 'sessionTimeoutMin')) add('auth', { session: { accessTtlMinutes: { admin: num(input.sessionTimeoutMin) } } })
  if (has(input, 'notifyPush') || has(input, 'notifyEmail') || has(input, 'notifySms')) {
    add('notifications', { channels: { ...(has(input, 'notifyPush') ? { push: Boolean(input.notifyPush) } : {}), ...(has(input, 'notifyEmail') ? { email: Boolean(input.notifyEmail) } : {}), ...(has(input, 'notifySms') ? { sms: Boolean(input.notifySms) } : {}) } })
  }

  if (has(input, 'storageProvider')) add('uploads', { storageProvider: input.storageProvider })
  extraPatches(input, (section, patch) => add(section as keyof Sections, patch))
  // No name: no Grievance Officer, rather than one with empty details.
  const privacy = (patches as Record<string, { grievanceOfficer?: { name: string | null } | null } | undefined>).privacy
  if (privacy?.grievanceOfficer && !privacy.grievanceOfficer.name) privacy.grievanceOfficer = null

  if (!Object.keys(patches).length) throw new ApiError(`Nothing in “${section}” can be saved on the server.`, 422)
  for (const [name, patch] of Object.entries(patches)) await api.patch(`/admin/settings/${name}`, patch)
  return getSettings()
}

interface AuditRow {
  id: number
  createdAt: string
  actorType: string
  actorName: string | null
  actorEmail: string | null
  action: string
  entityType: string
  entityId: string | null
}

const actorOf = (r: AuditRow) => r.actorName ?? r.actorEmail ?? (r.actorType === 'system' ? 'System' : r.actorType === 'anonymous' ? 'Unknown (signed out)' : title(r.actorType))

/** GET /admin/audit-logs?actorUserId= (newest first; the Actors filter sends a staff user id). */
export function listAudit(params: ListParams): Promise<Paged<AuditEntry>> {
  return pagedList(params, async (p) =>
    mapPage(
      await api.get<Paged<AuditRow>>('/admin/audit-logs', listQuery(p, { sort: { at: 'createdAt', actor: null, action: null, entity: null }, filters: { actor: 'actorUserId' } })),
      (r): AuditEntry => ({ id: String(r.id), at: r.createdAt, actor: actorOf(r), action: r.action, entity: r.entityId ? `${r.entityType} ${r.entityId}` : r.entityType }),
    ),
  )
}

/**
 * The Actors filter: KDC+ staff (GET /admin/admin-users, every page). Needs admin_users.view;
 * without it the filter is simply not offered.
 */
export async function listAuditActors(): Promise<{ value: string; label: string }[]> {
  if (!can('admin_users.view')) return []
  try {
    const all = await allPages((page, limit) => api.get<Paged<{ id: number; name: string | null; email: string | null }>>('/admin/admin-users', { page, limit }))
    return all.rows.map((u) => ({ value: String(u.id), label: u.name ?? u.email ?? `User ${u.id}` })).sort((a, b) => a.label.localeCompare(b.label))
  } catch {
    return []
  }
}

/** Demo only. */
export function resetDemoData(): Promise<boolean> {
  return Promise.reject(new ApiError('Only the demo has sample data to reset.', 400))
}
