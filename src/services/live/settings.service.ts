import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { allPages, listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { AuditEntry, ListParams, Paged, SystemSettings } from '@/types'

/**
 * The panel's one SystemSettings record is assembled from the server's sections
 * (general, auth, notifications, healthcare). Saving a panel section patches the
 * server sections it maps to; the server validates each section as a whole.
 * Integrations (secrets) are not part of this record and are never sent back.
 */

interface Sections {
  general: { legalName: string; supportEmail: string; supportPhone: string; gstin: string | null; timezone: string; maintenance: { enabled: boolean; message: string } }
  auth: { session: { accessTtlMinutes: { admin: number } } }
  notifications: { channels: { push: boolean; sms: boolean; email: boolean } }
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
  const add = (s: keyof Sections, patch: Record<string, unknown>) => (patches[s] = { ...patches[s], ...patch })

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
