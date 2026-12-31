import { api } from '@/lib/api/http'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import type {
  AdminNotification,
  AudienceCatalog,
  AudienceKey,
  BulkOutcome,
  CampaignDraft,
  CampaignRecord,
  CampaignReport,
  CampaignStats,
  ChannelHealth,
  Delivery,
  DeliveryStats,
  FailureReason,
  InboxScope,
  InboxSummary,
  ListParams,
  NotificationCategory,
  Paged,
  Priority,
  TemplateEvent,
  TemplateInput,
} from '@/types'

// ---------------------------------------------------------------- the admin's own inbox (/me/notifications)

interface ApiNotification {
  id: number
  event: string
  category: string
  title: string
  body: string
  data: { type?: string; code?: string | null } | null
  unread: boolean
  createdAt: string
  priority?: Priority
  actionable?: boolean
}

/**
 * Where a notice about each kind of record leads: the record itself where the screen
 * opens one from the URL, else its list. (Doctor verification opens by application id,
 * which the notice doesn't carry, so it goes to the queue searched for the doctor's code.)
 */
export function noticeHref(type: string | undefined, code: string | null | undefined, event?: string): string | undefined {
  const c = code ? encodeURIComponent(code) : ''
  switch (type) {
    case 'support_ticket':
      return c ? `/support?open=${c}` : '/support'
    // admin.doctor_registering: the doctor hasn't submitted yet (Doctors → Registering); the rest are in the queue. Both carry the doctor's code.
    case 'verification':
      if (event === 'admin.doctor_registering') return c ? `/doctors?view=registering&q=${c}` : '/doctors?view=registering'
      return c ? `/doctors/verification?q=${c}` : '/doctors/verification'
    case 'order':
      return c ? `/pharmacy?order=${c}` : '/pharmacy'
    case 'lab_booking':
    case 'lab_report':
      return c ? `/labs?open=${c}` : '/labs'
    case 'inventory':
      return '/pharmacy/store/inventory'
    // A partner pharmacy (paused, resumed, deactivated; its documents and change requests, which its Compliance tab holds).
    case 'pharmacy':
      return c ? `/pharmacy/partners/${c}${event && /document|change_requested/.test(event) ? '?tab=compliance' : event === 'admin.pharmacy_recall_issued' ? '?tab=activity' : ''}` : '/pharmacy?tab=partners'
    // A recall reached the KDC+ Store (its recall inbox; pharmacies issue their own recalls in their portal).
    // A pharmacy asked for a new medicine (KDC+ reviews it in Pharmacy approvals).
    case 'medicine_request':
      return '/pharmacy/approvals?tab=medicines'
    case 'recall':
      return c ? `/pharmacy/store/recalls/${c}` : '/pharmacy/store/recalls'
    case 'payment':
      // admin.refund_failed carries the refund's code (KDC-RF…).
      return code?.startsWith('KDC-RF') ? '/finance/refunds' : '/finance/transactions'
    case 'bank_account':
      return '/finance/bank-accounts'
    case 'payout':
      // admin.settlement_to_approve carries a pharmacy settlement's code (KDC-PST…); doctor payouts are on Finance.
      return code?.startsWith('KDC-PST') ? '/pharmacy/settlements' : '/finance/payouts'
    case 'campaign':
      return c ? `/notifications/campaigns/${c}` : '/notifications/campaigns'
    case 'account':
      return event === 'admin.identity_check_submitted' ? '/privacy?tab=ids' : event === 'admin.backup_failed' ? '/privacy?tab=backups' : undefined
    default:
      return undefined
  }
}

const toNotice = (n: ApiNotification): AdminNotification => ({
  id: String(n.id),
  category: n.category as NotificationCategory,
  title: n.title,
  body: n.body,
  at: n.createdAt,
  unread: n.unread,
  href: noticeHref(n.data?.type, n.data?.code, n.event),
  event: n.event,
  code: n.data?.code ?? null,
  priority: n.priority ?? 'normal',
  actionable: n.actionable ?? false,
})

const inboxQuery = (params: ListParams) => {
  const f = params.filters ?? {}
  return { q: params.q?.trim() || undefined, category: f.category || undefined, filter: f.read === 'unread' || f.read === 'read' ? f.read : undefined, kind: f.kind === 'action' || f.kind === 'info' ? f.kind : undefined }
}

/** GET /me/notifications?q=&category=&filter=unread|read&kind=action|info: newest first, searched and filtered on the server. */
export const listNotifications = (params: ListParams): Promise<Paged<AdminNotification>> =>
  pagedList(params, async (p) => mapPage(await api.get<Paged<ApiNotification>>('/me/notifications', { page: p.page, limit: Math.min(p.pageSize, 100), ...inboxQuery(p) }), toNotice))

/** GET /me/notifications/summary: totals and unread per category and kind (the filter chips). */
export const getInboxSummary = () => api.get<InboxSummary>('/me/notifications/summary')

/** POST /me/notifications/:id/read {read}. */
export async function setRead(id: string, unread: boolean): Promise<boolean> {
  await api.post(`/me/notifications/${encodeURIComponent(id)}/read`, { read: !unread })
  return true
}

/** POST /me/notifications/read-all {category?, kind?, q?}: only what the current filter shows. */
export async function markAllRead(scope: InboxScope = {}): Promise<{ updated: number }> {
  const r = await api.post<{ updated: number }>('/me/notifications/read-all', scope)
  return { updated: r?.updated ?? 0 }
}

/** POST /me/notifications/bulk {ids, action}. */
export async function bulkNotifications(ids: string[], action: 'read' | 'unread' | 'delete'): Promise<BulkOutcome> {
  const r = await api.post<BulkOutcome<number>>('/me/notifications/bulk', { ids: ids.map(Number), action })
  return { done: r.done.map(String), failed: r.failed.map((f) => ({ id: String(f.id), message: f.message })) }
}

/** DELETE /me/notifications/:id. */
export async function deleteNotification(id: string): Promise<boolean> {
  await api.del(`/me/notifications/${encodeURIComponent(id)}`)
  return true
}

// ---------------------------------------------------------------- campaigns (/admin/campaigns), maker-checker

const STATUS_FILTER = ['draft', 'pending_approval', 'scheduled', 'sending', 'sent', 'cancelled', 'rejected']

/** GET /admin/campaigns?status=&channel=&audience=&q= (newest first; the server doesn't sort). */
export const fetchCampaigns = (params: ListParams): Promise<Paged<CampaignRecord>> =>
  pagedList(params, (p) => api.get<Paged<CampaignRecord>>('/admin/campaigns', listQuery({ ...p, sort: undefined }, { filters: { status: (v) => (STATUS_FILTER.includes(v) ? { status: v } : null) } })))

export const getCampaign = (code: string) => api.get<CampaignRecord>(`/admin/campaigns/${encodeURIComponent(code)}`)
export const getCampaignStats = () => api.get<CampaignStats>('/admin/campaigns/stats')
export const getCampaignReport = (code: string) => api.get<CampaignReport>(`/admin/campaigns/${encodeURIComponent(code)}/report`)
export const getAudienceCatalog = () => api.get<AudienceCatalog>('/admin/campaigns/audiences')

/** GET /admin/campaigns/audience: everyone in it, and those who opted in (the only ones it reaches). */
export const getAudienceReach = (audience: AudienceKey, city?: string | null) => api.get<{ total: number; optedIn: number }>('/admin/campaigns/audience', { audience, ...(city ? { city } : {}) })

const draftBody = (d: CampaignDraft) => ({ title: d.title, body: d.body, audience: d.audienceKey, ...(d.audienceKey === 'city_patients' ? { city: d.city ?? '' } : {}), channel: d.channelKey, ...(d.channelKey === 'sms' ? { providerTemplateId: d.providerTemplateId || undefined } : {}) })

/** POST /admin/campaigns (new) or PATCH /admin/campaigns/:code (a draft or rejected one). `submit` also sends it for approval. */
export async function saveCampaign(draft: CampaignDraft, opts: { code?: string; submit?: boolean } = {}): Promise<CampaignRecord> {
  if (!opts.code) return api.post<CampaignRecord>('/admin/campaigns', { ...draftBody(draft), ...(draft.scheduledAt ? { scheduledAt: draft.scheduledAt } : {}), submit: Boolean(opts.submit) })
  const saved = await api.patch<CampaignRecord>(`/admin/campaigns/${encodeURIComponent(opts.code)}`, { ...draftBody(draft), scheduledAt: draft.scheduledAt })
  return opts.submit ? submitCampaign(saved.id) : saved
}

const action = (code: string, verb: string, body?: unknown) => api.post<CampaignRecord>(`/admin/campaigns/${encodeURIComponent(code)}/${verb}`, body)
export const submitCampaign = (code: string) => action(code, 'submit')
export const withdrawCampaign = (code: string) => action(code, 'withdraw')
export const approveCampaign = (code: string, sendNow = false, submittedAt?: string | null) => action(code, 'approve', { sendNow, ...(submittedAt ? { submittedAt } : {}) })
export const rejectCampaign = (code: string, reason: string) => action(code, 'reject', { reason })
/** POST /admin/campaigns/:code/send: approve and send now (pending), or send an approved one now. */
export const sendCampaign = (code: string) => action(code, 'send')
export const cancelCampaign = (code: string) => action(code, 'cancel')
export const testCampaign = (code: string) => api.post<{ channel: string; to: string | null; note: string | null }>(`/admin/campaigns/${encodeURIComponent(code)}/test`)

/** DELETE /admin/campaigns/:code. */
export async function deleteCampaign(id: string): Promise<boolean> {
  await api.del(`/admin/campaigns/${encodeURIComponent(id)}`)
  return true
}

/** POST /admin/campaigns/bulk {codes, action}: one result per campaign. */
export const bulkCampaigns = (codes: string[], what: 'cancel' | 'delete') => api.post<BulkOutcome>('/admin/campaigns/bulk', { codes, action: what })

// ---------------------------------------------------------------- templates (/admin/notification-templates)

export const listTemplates = () => api.get<TemplateEvent[]>('/admin/notification-templates')
const tpath = (event: string, channel: string) => `/admin/notification-templates/${encodeURIComponent(event)}/${encodeURIComponent(channel)}`
/** PUT …/:event/:channel {title?, body, providerTemplateId? (SMS), active?}: unknown {{variables}} are refused (422). Audited. */
export const saveTemplate = (event: string, channel: string, input: TemplateInput) => api.put<TemplateEvent>(tpath(event, channel), input)
/** DELETE …/:event/:channel: back to the default wording. Audited. */
export const resetTemplate = (event: string, channel: string) => api.del<TemplateEvent>(tpath(event, channel))
/** POST …/preview {title?, body?, vars?}: the wording with example values. */
export const previewTemplate = (event: string, channel: string, input: { title?: string; body?: string; vars?: Record<string, string> }) => api.post<{ title: string; body: string; length: number }>(`${tpath(event, channel)}/preview`, input)

// ---------------------------------------------------------------- delivery log (/admin/notification-deliveries)

interface ApiDelivery extends Omit<Delivery, 'id'> {
  id: number
}

/** GET /admin/notification-deliveries?status=&channel=&event=&accountType=&from=&to=&campaign=&q= (newest first). Recipients are masked by the server. */
export const listDeliveries = (params: ListParams): Promise<Paged<Delivery>> =>
  pagedList(params, async (p) => mapPage(await api.get<Paged<ApiDelivery>>('/admin/notification-deliveries', listQuery({ ...p, sort: undefined })), (d) => ({ ...d, id: String(d.id) })))

export const getDeliveryStats = (hours: number) => api.get<DeliveryStats>('/admin/notification-deliveries/stats', { hours })
export const getDeliveryFailures = async (hours: number) => (await api.get<{ rows: FailureReason[] }>('/admin/notification-deliveries/failures', { hours })).rows
/** Per channel: on in Settings, integration enabled and usable (status only, never credentials), last success and failure. */
export const getChannelHealth = () => api.get<ChannelHealth[]>('/admin/notification-deliveries/channels')
export async function retryDelivery(id: string): Promise<boolean> {
  await api.post(`/admin/notification-deliveries/${encodeURIComponent(id)}/retry`)
  return true
}
export async function retryDeliveries(ids: string[]): Promise<BulkOutcome> {
  const r = await api.post<BulkOutcome<number>>('/admin/notification-deliveries/retry', { ids: ids.map(Number) })
  return { done: r.done.map(String), failed: r.failed.map((f) => ({ id: String(f.id), message: f.message })) }
}
