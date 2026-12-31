import type {
  AdminNotification,
  AudienceCatalog,
  AudienceKey,
  BulkOutcome,
  CampaignDraft,
  CampaignRecord,
  CampaignReport,
  CampaignState,
  CampaignStats,
  ChannelHealth,
  ChannelKey,
  Delivery,
  DeliveryChannel,
  DeliveryStats,
  DeliveryStatus,
  FailureReason,
  InboxScope,
  InboxSummary,
  ListParams,
  TemplateEvent,
  TemplateInput,
} from '@/types'
import { nowIso, nowMs } from '@/lib/clock'
import { at, rng } from '@/mock-data/random'
import { ApiError, actorName, audit, byId, commit, db, nextId, query, respond } from './core'

/**
 * Demo mode: the admin inbox lives in the demo database (persisted); campaigns with
 * maker-checker, templates and the delivery log are generated here and kept for this visit.
 * The demo admin is "you" and may approve campaigns written by the content team.
 */

// ---------------------------------------------------------------- inbox

const URGENT = /urgent|breached|out of stock/i
const triage = (n: AdminNotification): AdminNotification => ({ ...n, priority: n.priority ?? (URGENT.test(n.title) ? 'urgent' : n.category === 'Payments' ? 'high' : 'normal'), actionable: n.actionable ?? n.category !== 'System' })
const matches = (n: AdminNotification, s: InboxScope & { read?: string }) => {
  const t = triage(n)
  if (s.category && n.category !== s.category) return false
  if (s.kind === 'action' && !t.actionable) return false
  if (s.kind === 'info' && t.actionable) return false
  if (s.read === 'unread' && !n.unread) return false
  if (s.read === 'read' && n.unread) return false
  const q = s.q?.trim().toLowerCase()
  return !q || [n.title, n.body, n.category, n.code ?? ''].some((v) => v.toLowerCase().includes(q))
}

/** GET /me/notifications */
export const listNotifications = (params: ListParams) =>
  respond(() => {
    const f = params.filters ?? {}
    const rows = db().notifications.filter((n) => matches(n, { category: f.category, kind: f.kind as InboxScope['kind'], read: f.read, q: params.q })).map(triage)
    return query(rows, { ...params, q: undefined, filters: {} }, { search: [] })
  })

/** GET /me/notifications/summary */
export const getInboxSummary = () =>
  respond((): InboxSummary => {
    const all = db().notifications.map(triage)
    const cats = [...new Set(all.map((n) => n.category))].sort()
    const c2 = (rows: AdminNotification[]) => ({ total: rows.length, unread: rows.filter((r) => r.unread).length })
    return { ...c2(all), urgentUnread: all.filter((n) => n.unread && n.priority === 'urgent').length, categories: cats.map((category) => ({ category, ...c2(all.filter((n) => n.category === category)) })), action: c2(all.filter((n) => n.actionable)), info: c2(all.filter((n) => !n.actionable)) }
  })

/** POST /me/notifications/:id/read */
export const setRead = (id: string, unread: boolean) =>
  respond(() => {
    byId(db().notifications, id).unread = unread
    commit('notifications')
    return true
  })

/** POST /me/notifications/read-all {category?, kind?, q?} */
export const markAllRead = (scope: InboxScope = {}) =>
  respond(() => {
    let updated = 0
    db().notifications.forEach((n) => {
      if (n.unread && matches(n, scope)) {
        n.unread = false
        updated++
      }
    })
    commit('notifications')
    return { updated }
  })

/** POST /me/notifications/bulk */
export const bulkNotifications = (ids: string[], action: 'read' | 'unread' | 'delete') =>
  respond((): BulkOutcome => {
    const d = db()
    const known = new Set(d.notifications.map((n) => n.id))
    const done = ids.filter((id) => known.has(id))
    if (action === 'delete') d.notifications = d.notifications.filter((n) => !done.includes(n.id))
    else d.notifications.forEach((n) => done.includes(n.id) && (n.unread = action === 'unread'))
    commit('notifications')
    return { done, failed: ids.filter((id) => !known.has(id)).map((id) => ({ id, message: 'Notification not found' })) }
  })

/** DELETE /me/notifications/:id */
export const deleteNotification = (id: string) =>
  respond(() => {
    const d = db()
    d.notifications = d.notifications.filter((n) => n.id !== id)
    commit('notifications')
    return true
  })

// ---------------------------------------------------------------- campaigns (maker-checker)

const AUDIENCES: { key: AudienceKey; label: string; accountType: 'patient' | 'doctor'; total: number; optedIn: number }[] = [
  { key: 'all_patients', label: 'All patients', accountType: 'patient', total: 48210, optedIn: 17940 },
  { key: 'members', label: 'KDC+ Plus subscribers', accountType: 'patient', total: 9120, optedIn: 4810 },
  { key: 'non_members', label: 'Non-subscribers', accountType: 'patient', total: 39090, optedIn: 13130 },
  { key: 'all_doctors', label: 'All doctors', accountType: 'doctor', total: 612, optedIn: 402 },
]
const CITIES = [['Hyderabad', 15400], ['Bengaluru', 9800], ['Chennai', 6200], ['Pune', 4100], ['Mumbai', 3900], ['Delhi', 3300]] as const
const CHANNEL_LABEL: Record<ChannelKey, string> = { in_app: 'In-app', push: 'Push', sms: 'SMS', email: 'Email' }
const LIMITS = { in_app: { title: 120, body: 500 }, push: { title: 65, body: 240 }, sms: { title: 120, body: 480 }, email: { title: 120, body: 500 } }
const CONTENT = { id: 'demo-content', name: 'Meera Joshi', you: false }
const OPS = { id: 'demo-ops', name: 'Priya Raghavan', you: false }
const me = () => ({ id: 'demo-me', name: actorName(), you: true })

const audienceLabel = (key: AudienceKey, city?: string | null) => (key === 'city_patients' ? `Patients in ${city}` : AUDIENCES.find((a) => a.key === key)!.label)
const reachOf = (key: AudienceKey, city?: string | null) => (key === 'city_patients' ? Math.round((CITIES.find((c) => c[0] === city)?.[1] ?? 800) * 0.37) : AUDIENCES.find((a) => a.key === key)!.optedIn)

let records: CampaignRecord[] | null = null
const timelines = new Map<string, CampaignReport['timeline']>()

function seedRecords(): CampaignRecord[] {
  const r = rng(2121)
  const plan: [string, string, AudienceKey, ChannelKey, CampaignState, number][] = [
    ['Winter wellness week', 'Vitamin D and B12 tests at 40% off from 1 December. Book a home collection in two taps.', 'all_patients', 'email', 'pending_approval', -4],
    ['Flu shots near you', 'Book your annual flu shot at a partner clinic. Slots open this weekend.', 'all_patients', 'push', 'pending_approval', -2],
    ['Doctors: payout statement', 'Your monthly payout statement with TDS is ready in Earnings.', 'all_doctors', 'in_app', 'draft', 0],
    ['Weekend medicine offer', 'Flat 15% off on medicine orders above ₹999 this weekend. T&C apply.', 'non_members', 'sms', 'rejected', -1],
    ['New: dermatologists on KDC+', 'Skin and hair concerns? Consult top dermatologists by video.', 'non_members', 'push', 'scheduled', -3],
    ['Diabetes care week', 'HbA1c at home with a free doctor review this week.', 'members', 'push', 'scheduled', -6],
    ['Monsoon fever? Consult in 10 minutes', 'Video consult a general physician from home. First consultation at ₹299.', 'all_patients', 'push', 'sent', 6],
    ['Full body checkup at ₹1,199', 'Home sample collection, reports in 24 hours.', 'all_patients', 'in_app', 'sent', 14],
    ['Your KDC+ Plus savings', 'Subscribers saved ₹640 on average last month.', 'members', 'email', 'sent', 21],
    ['Hyderabad health camp', 'Free BP and sugar checks at partner labs this weekend.', 'city_patients', 'sms', 'sent', 33],
    ['Refill reminder', 'Reorder your regular medicines in two taps.', 'all_patients', 'push', 'sent', 48],
    ['Psychiatry consultations', 'Private video consultations with verified psychiatrists.', 'all_patients', 'push', 'cancelled', 9],
  ]
  return plan.map(([title, body, audienceKey, channelKey, status, days], i): CampaignRecord => {
    const city = audienceKey === 'city_patients' ? 'Hyderabad' : null
    const sent = status === 'sent'
    const recipients = sent ? reachOf(audienceKey, city) : 0
    const failed = sent && channelKey !== 'in_app' ? Math.round(recipients * (0.01 + r.next() * 0.03)) : 0
    const skipped = sent && channelKey !== 'in_app' ? Math.round(recipients * (0.03 + r.next() * 0.04)) : 0
    const when = days > 0 ? at(days, 11, 0) : at(days, 10, 30)
    const createdAt = at(Math.max(days, 0) + 3, 16, 30)
    const decided = ['scheduled', 'sent'].includes(status)
    return {
      id: `KDC-CP-${String(7100 + i)}`, title, body, audience: audienceLabel(audienceKey, city), audienceKey, city, channel: CHANNEL_LABEL[channelKey], channelKey, providerTemplateId: channelKey === 'sms' ? `6${r.digits(8)}` : null, status,
      scheduledAt: status === 'draft' ? null : when, startedAt: sent ? when : null, sentAt: sent ? when : null, recipients, reached: recipients - failed - skipped, pending: 0, failed, skipped,
      createdAt, updatedAt: createdAt, cancelledAt: status === 'cancelled' ? at(days + 1, 15, 0) : null,
      createdBy: CONTENT, submittedBy: status === 'draft' ? null : CONTENT, submittedAt: status === 'draft' ? null : at(Math.max(days, 0) + 2, 12, 0),
      approvedBy: decided ? me() : null, approvedAt: decided ? at(Math.max(days, 0) + 1, 10, 0) : null,
      rejectedBy: status === 'rejected' ? OPS : null, rejectedAt: status === 'rejected' ? at(1, 12, 15) : null, rejectedReason: status === 'rejected' ? 'Add the DLT-approved opt-out text (“Reply STOP”) and the offer end date.' : null, youCannotApprove: false,
    }
  })
}

const all = () => (records ??= seedRecords())
const find = (code: string) => {
  const c = all().find((x) => x.id === code)
  if (!c) throw new ApiError('Campaign not found', 404)
  return c
}
const log = (c: CampaignRecord, action: string, details: Record<string, unknown> = {}, actor = actorName()) => {
  const t = timelines.get(c.id) ?? baseTimeline(c)
  t.push({ at: nowIso(), action, actor, actorType: 'admin', details })
  timelines.set(c.id, t)
  audit(`Campaign ${action}`, c.id)
}
function baseTimeline(c: CampaignRecord): CampaignReport['timeline'] {
  const t: CampaignReport['timeline'] = [{ at: c.createdAt, action: 'created', actor: c.createdBy?.name ?? 'An admin', actorType: 'admin', details: { channel: c.channelKey } }]
  if (c.submittedAt) t.push({ at: c.submittedAt, action: 'submitted', actor: c.submittedBy?.name ?? 'An admin', actorType: 'admin', details: { scheduledAt: c.scheduledAt } })
  if (c.rejectedAt) t.push({ at: c.rejectedAt, action: 'rejected', actor: c.rejectedBy?.name ?? 'An approver', actorType: 'admin', details: { reason: c.rejectedReason } })
  if (c.approvedAt) t.push({ at: c.approvedAt, action: 'approved', actor: c.approvedBy?.name ?? 'An approver', actorType: 'admin', details: { scheduledAt: c.scheduledAt } })
  if (c.startedAt) t.push({ at: c.startedAt, action: 'started', actor: 'System', actorType: 'system', details: {} })
  if (c.sentAt) t.push({ at: c.sentAt, action: 'completed', actor: 'System', actorType: 'system', details: { recipients: c.recipients } })
  if (c.cancelledAt) t.push({ at: c.cancelledAt, action: 'cancelled', actor: c.createdBy?.name ?? 'An admin', actorType: 'admin', details: {} })
  return t
}
const move = (c: CampaignRecord, allowed: CampaignState[], verb: string) => {
  if (!allowed.includes(c.status)) throw new ApiError(`A ${c.status.replace('_', ' ')} campaign can’t be ${verb}.`, 409)
}

export const fetchCampaigns = (params: ListParams) =>
  respond(() => query(all(), { ...params, sort: params.sort ?? { key: 'createdAt', dir: 'desc' } }, { search: ['id', 'title', 'body'], filter: { channel: (r, v) => r.channelKey === v || r.channel === v, audience: (r, v) => r.audienceKey === v } }))

export const getCampaign = (code: string) => respond(() => ({ ...find(code) }))

export const getCampaignStats = () =>
  respond((): CampaignStats => {
    const rows = all()
    const byStatus = Object.fromEntries((['draft', 'pending_approval', 'scheduled', 'sending', 'sent', 'cancelled', 'rejected'] as CampaignState[]).map((s) => [s, rows.filter((r) => r.status === s).length])) as Record<CampaignState, number>
    const period = (from: number, to: number) => {
      const sent = rows.filter((r) => r.status === 'sent' && r.sentAt && Date.parse(r.sentAt) >= from && Date.parse(r.sentAt) < to)
      const outside = sent.filter((r) => r.channelKey !== 'in_app')
      const accepted = sent.reduce((t, r) => t + (r.channelKey === 'in_app' ? 0 : r.reached), 0)
      const failed = outside.reduce((t, r) => t + r.failed, 0)
      const skipped = outside.reduce((t, r) => t + r.skipped, 0)
      return { campaigns: sent.length, reach: sent.reduce((t, r) => t + r.recipients, 0), deliveries: accepted + failed + skipped, accepted, failed, skipped, deliveryRate: accepted + failed ? Math.round((accepted / (accepted + failed)) * 1000) / 10 : null }
    }
    const now = nowMs()
    const next = rows.filter((r) => r.status === 'scheduled' && r.scheduledAt && Date.parse(r.scheduledAt) > now).sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!))[0]
    return { byStatus, total: rows.length, last30: period(now - 30 * 86_400_000, now), previous30: period(now - 60 * 86_400_000, now - 30 * 86_400_000), nextScheduled: next ? { id: next.id, title: next.title, scheduledAt: next.scheduledAt!, channel: next.channel } : null }
  })

export const getCampaignReport = (code: string) =>
  respond((): CampaignReport => {
    const c = find(code)
    const inApp = c.channelKey === 'in_app'
    const reasons: Record<string, string[]> = { push: ['UNREGISTERED: the device token is no longer valid', 'No device with a live session'], sms: ['MSG91 401: DLT template not approved', 'Number on the DND registry'], email: ['SMTP 550: mailbox unavailable', 'SMTP 552: mailbox full'] }
    const failures: CampaignReport['failures'] = inApp || !c.recipients ? [] : [
      { status: 'failed', reason: reasons[c.channelKey][0], count: c.failed },
      { status: 'skipped', reason: 'Turned off by the user', count: Math.ceil(c.skipped * 0.6) },
      { status: 'skipped', reason: reasons[c.channelKey][1], count: Math.floor(c.skipped * 0.4) },
    ].filter((f) => f.count > 0) as CampaignReport['failures']
    return { id: c.id, channel: c.channelKey, funnel: { targeted: c.recipients, queued: c.pending, sent: inApp ? c.recipients : c.reached, delivered: inApp ? c.recipients : null, failed: c.failed, skipped: c.skipped, read: Math.round(c.recipients * 0.38) }, failures, timeline: timelines.get(c.id) ?? baseTimeline(c) }
  })

export const getAudienceCatalog = () =>
  respond((): AudienceCatalog => ({ audiences: [...AUDIENCES.map((a) => ({ ...a, needsCity: false })), { key: 'city_patients', label: 'Patients in a city', accountType: 'patient', total: null, optedIn: null, needsCity: true }], cities: CITIES.map(([city, patients]) => ({ city, patients })), limits: LIMITS, optIn: { patient: 'Offers', doctor: 'Product updates' } }))

export const getAudienceReach = (audience: AudienceKey, city?: string | null) =>
  respond(() => {
    if (audience === 'city_patients' && !city) throw new ApiError('Choose the city', 422, { city: ['Choose the city'] })
    const optedIn = reachOf(audience, city)
    return { total: audience === 'city_patients' ? (CITIES.find((c) => c[0] === city)?.[1] ?? 800) : AUDIENCES.find((a) => a.key === audience)!.total, optedIn }
  })

function check(d: CampaignDraft) {
  const errors: Record<string, string[]> = {}
  const l = LIMITS[d.channelKey]
  if (d.title.trim().length < 3) errors.title = ['At least 3 characters']
  if (d.body.trim().length < 3) errors.body = ['At least 3 characters']
  if (d.title.length > l.title) errors.title = [`${CHANNEL_LABEL[d.channelKey]} titles can be at most ${l.title} characters`]
  if (d.body.length > l.body) errors.body = [`At most ${l.body} characters`]
  if (d.audienceKey === 'city_patients' && !d.city) errors.city = ['Choose the city']
  if (d.channelKey === 'sms' && !d.providerTemplateId) errors.providerTemplateId = ['SMS campaigns need the DLT-registered promotional template id']
  if (d.scheduledAt && Date.parse(d.scheduledAt) < nowMs() - 60_000) errors.scheduledAt = ['Choose a time in the future']
  if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0][0], 422, errors)
}

export const saveCampaign = (draft: CampaignDraft, opts: { code?: string; submit?: boolean } = {}) =>
  respond((): CampaignRecord => {
    check(draft)
    const fields = { title: draft.title.trim(), body: draft.body.trim(), audienceKey: draft.audienceKey, city: draft.audienceKey === 'city_patients' ? (draft.city ?? null) : null, audience: audienceLabel(draft.audienceKey, draft.city), channelKey: draft.channelKey, channel: CHANNEL_LABEL[draft.channelKey], providerTemplateId: draft.channelKey === 'sms' ? (draft.providerTemplateId ?? null) : null, scheduledAt: draft.scheduledAt, updatedAt: nowIso() }
    let c: CampaignRecord
    if (opts.code) {
      c = find(opts.code)
      move(c, ['draft', 'rejected'], 'changed')
      Object.assign(c, fields)
      log(c, 'updated')
    } else {
      c = { ...fields, id: nextId('KDC-CP-', all()), status: 'draft', startedAt: null, sentAt: null, recipients: 0, reached: 0, pending: 0, failed: 0, skipped: 0, createdAt: nowIso(), cancelledAt: null, createdBy: me(), submittedBy: null, submittedAt: null, approvedBy: null, approvedAt: null, rejectedBy: null, rejectedAt: null, rejectedReason: null, youCannotApprove: true }
      all().unshift(c)
      timelines.set(c.id, [])
      log(c, 'created')
    }
    if (opts.submit) {
      Object.assign(c, { status: 'pending_approval', submittedBy: me(), submittedAt: nowIso(), youCannotApprove: true, rejectedBy: null, rejectedAt: null, rejectedReason: null })
      log(c, 'submitted')
    }
    return { ...c }
  })

const transition = (code: string, fn: (c: CampaignRecord) => void) => respond(() => {
  const c = find(code)
  fn(c)
  return { ...c }
})
const fourEyes = (c: CampaignRecord) => {
  if (c.youCannotApprove) throw new ApiError('You wrote or submitted this campaign, so someone else must approve it.', 403)
}
const goOut = (c: CampaignRecord) => {
  Object.assign(c, { status: 'sent', startedAt: nowIso(), sentAt: nowIso(), recipients: reachOf(c.audienceKey, c.city), scheduledAt: nowIso() })
  c.failed = c.channelKey === 'in_app' ? 0 : Math.round(c.recipients * 0.02)
  c.skipped = c.channelKey === 'in_app' ? 0 : Math.round(c.recipients * 0.05)
  c.reached = c.recipients - c.failed - c.skipped
}

export const submitCampaign = (code: string) =>
  transition(code, (c) => {
    move(c, ['draft', 'rejected'], 'submitted')
    Object.assign(c, { status: 'pending_approval', submittedBy: me(), submittedAt: nowIso(), youCannotApprove: true, rejectedReason: null })
    log(c, 'submitted')
  })
export const withdrawCampaign = (code: string) =>
  transition(code, (c) => {
    move(c, ['pending_approval'], 'withdrawn')
    Object.assign(c, { status: 'draft', submittedBy: null, submittedAt: null })
    log(c, 'withdrawn')
  })
export const approveCampaign = (code: string, sendNow = false, _submittedAt?: string | null) =>
  transition(code, (c) => {
    move(c, ['pending_approval'], 'approved')
    fourEyes(c)
    Object.assign(c, { status: 'scheduled', approvedBy: me(), approvedAt: nowIso() })
    log(c, 'approved', { scheduledAt: c.scheduledAt })
    if (sendNow || !c.scheduledAt || Date.parse(c.scheduledAt) <= nowMs()) {
      goOut(c)
      log(c, 'completed', { recipients: c.recipients }, 'System')
    }
  })
export const rejectCampaign = (code: string, reason: string) =>
  transition(code, (c) => {
    move(c, ['pending_approval'], 'rejected')
    fourEyes(c)
    Object.assign(c, { status: 'rejected', rejectedBy: me(), rejectedAt: nowIso(), rejectedReason: reason })
    log(c, 'rejected', { reason })
  })
export const sendCampaign = (code: string) =>
  transition(code, (c) => {
    if (c.status === 'draft' || c.status === 'rejected') throw new ApiError('Submit this campaign for approval first.', 409)
    move(c, ['pending_approval', 'scheduled'], 'sent')
    fourEyes(c)
    if (c.status === 'pending_approval') {
      Object.assign(c, { approvedBy: me(), approvedAt: nowIso() })
      log(c, 'approved', { sendNow: true })
    } else log(c, 'sent')
    goOut(c)
    log(c, 'completed', { recipients: c.recipients }, 'System')
  })
export const cancelCampaign = (code: string) =>
  transition(code, (c) => {
    move(c, ['draft', 'pending_approval', 'scheduled', 'rejected'], 'cancelled')
    Object.assign(c, { status: 'cancelled', cancelledAt: nowIso() })
    log(c, 'cancelled')
  })
export const testCampaign = (code: string) =>
  respond((): { channel: string; to: string | null; note: string | null } => {
    const c = find(code)
    const d = db()
    d.notifications.unshift({ id: nextId('KDC-NT-', d.notifications), category: 'Campaigns', title: `[Test] ${c.title}`, body: c.body, at: nowIso(), unread: true, href: `/notifications/campaigns/${c.id}`, event: 'campaign.test', code: c.id, priority: 'normal', actionable: false })
    commit('notifications')
    log(c, 'test_sent', { channel: c.channelKey })
    return { channel: c.channelKey, to: c.channelKey === 'in_app' ? 'your inbox' : c.channelKey === 'push' ? 'your signed-in devices' : c.channelKey === 'sms' ? 'your mobile number' : 'your email', note: null }
  })

export const deleteCampaign = (id: string) =>
  respond(() => {
    const c = find(id)
    move(c, ['draft', 'cancelled', 'rejected'], 'deleted')
    records = all().filter((x) => x.id !== id)
    audit('Deleted campaign', id)
    return true
  })

export const bulkCampaigns = (codes: string[], what: 'cancel' | 'delete') =>
  respond((): BulkOutcome => {
    const out: BulkOutcome = { done: [], failed: [] }
    for (const code of codes) {
      const c = all().find((x) => x.id === code)
      if (!c) out.failed.push({ id: code, message: 'Campaign not found' })
      else if (what === 'cancel' && !['draft', 'pending_approval', 'scheduled', 'rejected'].includes(c.status)) out.failed.push({ id: code, message: `A ${c.status} campaign can’t be cancelled.` })
      else if (what === 'delete' && !['draft', 'cancelled', 'rejected'].includes(c.status)) out.failed.push({ id: code, message: 'Only drafts, rejected and cancelled campaigns can be deleted.' })
      else {
        if (what === 'cancel') {
          Object.assign(c, { status: 'cancelled', cancelledAt: nowIso() })
          log(c, 'cancelled')
        } else records = all().filter((x) => x.id !== code)
        out.done.push(code)
      }
    }
    return out
  })

// ---------------------------------------------------------------- templates

type Def = [event: string, audience: TemplateEvent['audience'], category: string, description: string, channels: ChannelKey[], variables: string[], title: string, body: string, priority?: 'urgent' | 'high', actionable?: boolean]
const DEFS: Def[] = [
  ['appointment.confirmed', 'patient', 'Appointments', 'A booking is confirmed (paid, or a free follow-up)', ['push', 'sms'], ['doctor', 'mode', 'date', 'time', 'code'], 'Appointment confirmed', '{{doctor}} · {{mode}} on {{date}} at {{time}}. Booking {{code}}.'],
  ['appointment.cancelled', 'patient', 'Appointments', 'An appointment is cancelled', ['push', 'sms'], ['doctor', 'date', 'time', 'reason', 'refund', 'code'], 'Appointment cancelled', 'Your appointment with {{doctor}} on {{date}} at {{time}} was cancelled: {{reason}}. {{refund}}'],
  ['appointment.reminder', 'patient', 'Appointments', '30 minutes before a confirmed appointment', ['push'], ['doctor', 'mode', 'time', 'code'], 'Your consultation starts in 30 minutes', '{{doctor}} · {{mode}} at {{time}}'],
  ['prescription.issued', 'patient', 'Prescriptions', 'A doctor issued a prescription', ['push'], ['doctor', 'code', 'items'], 'New prescription', '{{doctor}} prescribed {{items}}. Prescription {{code}}.'],
  ['order.cancelled', 'patient', 'Pharmacy', 'A medicine order is cancelled', ['push', 'sms'], ['code', 'reason', 'refund'], 'Order cancelled', 'Order {{code}} was cancelled: {{reason}}. {{refund}}'],
  ['lab.report_ready', 'patient', 'Diagnostics', 'A lab report is published', ['push'], ['person', 'flagged', 'code'], 'Lab report ready', 'The report for {{person}} is ready{{flagged}}. {{code}}'],
  ['payment.refunded', 'patient', 'Payments', 'A refund reached the payment provider', ['push', 'email'], ['amount', 'ref'], 'Refund processed', '₹{{amount}} for {{ref}} is on its way back to your account. Banks take 5–7 working days.'],
  ['doctor.appointment_booked', 'doctor', 'Appointments', 'A patient booked (paid) an appointment', ['push'], ['patient', 'mode', 'date', 'time', 'code'], 'New appointment', '{{patient}} · {{mode}} on {{date}} at {{time}}'],
  ['doctor.payout_paid', 'doctor', 'Payments', 'A payout was paid into the bank account', ['push', 'email'], ['amount', 'account', 'utr'], 'Payout credited', '₹{{amount}} was paid to {{account}}. UTR {{utr}}.'],
  ['doctor.verification_decided', 'doctor', 'System', 'The verification application was approved or rejected', ['push', 'sms', 'email'], ['outcome', 'reason'], 'Verification {{outcome}}', 'Your KDC+ verification was {{outcome}}. {{reason}}'],
  ['agent.booking_assigned', 'agent', 'booking', 'A home collection was assigned to the agent', ['push'], ['code', 'date', 'window', 'area'], 'New collection assigned', '{{area}} · {{date}}, {{window}}. Booking {{code}}.'],
  ['pharmacy.inventory_alert', 'pharmacy', 'Inventory', 'Daily, to a partner pharmacy’s owner: stock to look at', ['email'], ['pharmacy', 'lowStock', 'outOfStock', 'expired', 'expiringSoon', 'date'], 'Stock to look at today', '{{pharmacy}}: {{lowStock}} low, {{outOfStock}} out of stock, {{expired}} expired batches and {{expiringSoon}} expiring within 30 days.'],
  ['admin.ticket_created', 'admin', 'Support', 'A patient, doctor or agent opened a support ticket', [], ['code', 'subject', 'requester', 'category'], 'New ticket: {{subject}}', '{{requester}} · {{category}} · {{code}}', undefined, true],
  ['admin.lab_unassigned', 'admin', 'Diagnostics', 'A home collection starts within 3 hours and has no agent', [], ['code', 'window'], 'Collection needs an agent', '{{code}} starts {{window}} and has no agent yet.', 'urgent', true],
  ['admin.refund_failed', 'admin', 'Payments', 'The payment provider refused a refund', [], ['code', 'amount', 'error'], 'Refund failed', 'Refund {{code}} (₹{{amount}}) failed: {{error}}', 'high', true],
  ['admin.campaign_pending', 'admin', 'Campaigns', 'A campaign was submitted for approval', [], ['code', 'title', 'requester', 'audience', 'channel'], 'Campaign to approve: {{title}}', '{{requester}} submitted {{code}} · {{channel}} to {{audience}}', 'high', true],
]
const PREFS: Record<string, string> = { 'appointment.reminder': 'notifications.appointmentReminders', 'doctor.appointment_booked': 'notifications.appointmentBooked', 'doctor.payout_paid': 'notifications.payoutCredited' }

let templates: TemplateEvent[] | null = null
function seedTemplates(): TemplateEvent[] {
  return DEFS.map(([event, audience, category, description, channels, variables, title, body, priority, actionable]) => {
    const custom = event === 'appointment.confirmed' ? 'sms' : event === 'payment.refunded' ? 'push' : null
    const chans = (['in_app', ...channels] as ChannelKey[]).map((channel) => {
      const isCustom = channel === custom
      return { channel, title: isCustom && channel === 'push' ? 'Refund on its way: ₹{{amount}}' : title, body: isCustom ? (channel === 'sms' ? 'KDC+: {{doctor}}, {{date}} {{time}} ({{mode}}) is confirmed. Booking {{code}}.' : '₹{{amount}} for {{ref}} is being refunded. It reaches your bank in 5–7 working days.') : body, providerTemplateId: channel === 'sms' ? (isCustom ? '1107161234567890123' : null) : null, active: true, customised: isCustom, ready: channel !== 'sms' || isCustom, default: { title, body }, updatedAt: isCustom ? at(6, 15, 20) : null, updatedBy: isCustom ? 'Meera Joshi' : null }
    })
    const edited = chans.find((c) => c.customised)
    return { event, audience, category, description, preference: PREFS[event] ?? null, permission: audience === 'admin' ? 'support.edit' : null, variables, priority: priority ?? 'normal', actionable: Boolean(actionable), customised: Boolean(edited), lastEditedAt: edited?.updatedAt ?? null, lastEditedBy: edited?.updatedBy ?? null, smsMax: 480, channels: chans }
  })
}
const tpl = () => (templates ??= seedTemplates())
const tplOf = (event: string) => {
  const t = tpl().find((x) => x.event === event)
  if (!t) throw new ApiError('Unknown notification', 404)
  return t
}
const VAR = /\{\{\s*([a-zA-Z]+)\s*\}\}/g
const render = (text: string, vars: Record<string, string>) => text.replace(VAR, (_, k: string) => vars[k] ?? '').replace(/ {2,}/g, ' ').replace(/ ([.,:])/g, '$1').trim()

export const listTemplates = () => respond(() => tpl().map((t) => ({ ...t, channels: t.channels.map((c) => ({ ...c })) })))
export const saveTemplate = (event: string, channel: string, input: TemplateInput) =>
  respond((): TemplateEvent => {
    const t = tplOf(event)
    const c = t.channels.find((x) => x.channel === channel)
    if (!c) throw new ApiError(`${event} isn't sent by ${channel}`, 400)
    const unknown = [...`${input.title ?? ''} ${input.body}`.matchAll(VAR)].map((m) => m[1]).filter((v) => !t.variables.includes(v))
    if (unknown.length) throw new ApiError(`Unknown variable: {{${unknown[0]}}}`, 422, { body: [`Unknown variable${unknown.length > 1 ? 's' : ''}: ${[...new Set(unknown)].map((v) => `{{${v}}}`).join(', ')}`] })
    Object.assign(c, { title: input.title ?? c.title, body: input.body, providerTemplateId: input.providerTemplateId ?? null, active: input.active ?? true, customised: true, ready: channel !== 'sms' || Boolean(input.providerTemplateId), updatedAt: nowIso(), updatedBy: actorName() })
    Object.assign(t, { customised: true, lastEditedAt: c.updatedAt, lastEditedBy: c.updatedBy })
    audit('Saved notification wording', `${event}:${channel}`)
    return { ...t, channels: t.channels.map((x) => ({ ...x })) }
  })
export const resetTemplate = (event: string, channel: string) =>
  respond((): TemplateEvent => {
    const t = tplOf(event)
    const c = t.channels.find((x) => x.channel === channel)!
    Object.assign(c, { title: c.default.title, body: c.default.body, providerTemplateId: null, active: true, customised: false, ready: channel !== 'sms', updatedAt: null, updatedBy: null })
    const edited = t.channels.filter((x) => x.customised)
    Object.assign(t, { customised: edited.length > 0, lastEditedAt: edited[0]?.updatedAt ?? null, lastEditedBy: edited[0]?.updatedBy ?? null })
    audit('Reset notification wording', `${event}:${channel}`)
    return { ...t, channels: t.channels.map((x) => ({ ...x })) }
  })
export const previewTemplate = (event: string, channel: string, input: { title?: string; body?: string; vars?: Record<string, string> }) =>
  respond(() => {
    const t = tplOf(event)
    const c = t.channels.find((x) => x.channel === channel)!
    const vars = Object.fromEntries(t.variables.map((v) => [v, input.vars?.[v] ?? `[${v}]`]))
    const body = render(input.body ?? c.body, vars)
    return { title: render(input.title ?? c.title, vars), body, length: body.length }
  })

// ---------------------------------------------------------------- delivery log

let deliveries: Delivery[] | null = null
function seedDeliveries(): Delivery[] {
  const r = rng(3131)
  const names = ['Arjun Sharma', 'Priya Nair', 'Kavya Rao', 'Rahul Verma', 'Sneha Iyer', 'Dr. Anil Kumar', 'Dr. Lakshmi Reddy', 'Imran Khan', 'Divya Menon', 'Suresh Babu', 'Field agent Ravi', 'Apollo Pharmacy Kondapur']
  const events: [string, DeliveryChannel[], string][] = [['appointment.confirmed', ['push', 'sms'], 'Appointment confirmed'], ['appointment.reminder', ['push'], 'Your consultation starts in 30 minutes'], ['order.updated', ['push'], 'Out for delivery'], ['payment.refunded', ['push', 'email'], 'Refund processed'], ['doctor.appointment_booked', ['push'], 'New appointment'], ['doctor.payout_paid', ['push', 'email'], 'Payout credited'], ['agent.booking_assigned', ['push'], 'New collection assigned'], ['pharmacy.inventory_alert', ['email'], 'Stock to look at today'], ['campaign', ['push', 'sms', 'email'], 'Monsoon fever? Consult in 10 minutes']]
  const reasons: Record<DeliveryChannel, string[]> = { push: ['UNREGISTERED: the device token is no longer valid', 'UNAVAILABLE: FCM is temporarily unavailable'], sms: ['MSG91 401: DLT template not approved', 'MSG91: number on the DND registry'], email: ['SMTP 550: mailbox unavailable', 'SMTP 552: mailbox full'] }
  const skips = ['Turned off by the user', 'No device has push notifications on', 'No email address']
  const now = nowMs()
  return Array.from({ length: 360 }, (_, i): Delivery => {
    const [event, chans, title] = r.pick(events)
    const channel = r.pick(chans)
    const status = r.weighted<DeliveryStatus>([['sent', 80], ['delivered', 4], ['failed', 7], ['skipped', 8], ['queued', 1]])
    const who = r.pick(names)
    const accountType = who.startsWith('Dr.') ? 'doctor' : who.startsWith('Field') ? 'agent' : who.startsWith('Apollo') ? 'pharmacy' : 'patient'
    const created = new Date(now - Math.floor(i * 0.55 * 3_600_000) - r.int(0, 50) * 60_000).toISOString()
    return {
      id: String(90000 - i), event, channel, to: { name: who, accountType, recipient: channel === 'sms' ? `••••••${r.digits(4)}` : channel === 'email' ? `${who[0].toLowerCase()}•••@gmail.com` : `${r.int(1, 2)} device${r.chance(0.2) ? 's' : ''}` }, title, status,
      attempts: status === 'failed' ? 5 : status === 'skipped' ? 0 : status === 'queued' ? r.int(1, 3) : 1, error: status === 'failed' ? r.pick(reasons[channel]) : status === 'skipped' ? r.pick(skips) : null,
      provider: channel === 'push' ? 'fcm' : channel === 'sms' ? 'msg91' : 'smtp', providerMessageId: status === 'sent' || status === 'delivered' ? (channel === 'push' ? `projects/kdcplus/messages/0:${r.digits(16)}` : channel === 'sms' ? `3364${r.digits(16)}` : null) : null,
      campaign: event === 'campaign' ? 'KDC-CP-7106' : null, nextAttemptAt: status === 'queued' ? new Date(now + 120_000).toISOString() : null, sentAt: status === 'sent' || status === 'delivered' ? created : null, createdAt: created,
    }
  })
}
const dl = () => (deliveries ??= seedDeliveries())
const dayIst = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(iso))

export const listDeliveries = (params: ListParams) =>
  respond(() =>
    query(dl(), { ...params, sort: undefined }, {
      search: ['event', 'providerMessageId', 'title'],
      filter: { accountType: (r, v) => r.to.accountType === v, from: (r, v) => dayIst(r.createdAt) >= v, to: (r, v) => dayIst(r.createdAt) <= v, campaign: (r, v) => r.campaign === v },
    }),
  )

export const getDeliveryStats = (hours: number) =>
  respond((): DeliveryStats => {
    const since = nowMs() - hours * 3_600_000
    const zero = () => ({ queued: 0, sent: 0, delivered: 0, failed: 0, skipped: 0 })
    const out: DeliveryStats = { hours, push: zero(), sms: zero(), email: zero() }
    for (const d of dl()) if (Date.parse(d.createdAt) >= since) out[d.channel][d.status]++
    return out
  })

export const getDeliveryFailures = (hours: number) =>
  respond((): FailureReason[] => {
    const since = nowMs() - hours * 3_600_000
    const map = new Map<string, FailureReason>()
    for (const d of dl()) {
      if (Date.parse(d.createdAt) < since || (d.status !== 'failed' && d.status !== 'skipped')) continue
      const k = `${d.channel}|${d.status}|${d.error}`
      const row = map.get(k) ?? { channel: d.channel, status: d.status, reason: d.error ?? 'No reason recorded', count: 0 }
      row.count++
      map.set(k, row)
    }
    return [...map.values()].sort((a, b) => b.count - a.count)
  })

export const getChannelHealth = () =>
  respond((): ChannelHealth[] =>
    (['push', 'sms', 'email'] as DeliveryChannel[]).map((channel) => {
      const rows = dl().filter((d) => d.channel === channel)
      const ok = rows.find((d) => d.status === 'sent')
      const bad = rows.find((d) => d.status === 'failed')
      const configured = channel !== 'sms'
      return { channel, provider: channel === 'push' ? 'fcm' : channel === 'sms' ? 'msg91' : 'smtp', integration: `${channel}.${channel === 'push' ? 'fcm' : channel === 'sms' ? 'msg91' : 'smtp'}`, label: channel === 'push' ? 'Firebase Cloud Messaging' : channel === 'sms' ? 'MSG91 (SMS, DLT templates)' : 'SMTP email', channelOn: true, enabled: configured, status: configured ? 'valid' : 'unconfigured', configured, usable: configured, healthy: configured, lastCheckedAt: configured ? at(2, 10, 0) : null, lastSuccessAt: ok?.sentAt ?? null, lastFailureAt: bad?.createdAt ?? null, lastFailureReason: bad?.error ?? null, queued: rows.filter((d) => d.status === 'queued').length }
    }),
  )

export const retryDelivery = (id: string) =>
  respond(() => {
    const d = dl().find((x) => x.id === id)
    if (!d) throw new ApiError('Delivery not found', 404)
    if (d.status !== 'failed') throw new ApiError('Only failed deliveries can be retried.', 409)
    Object.assign(d, { status: 'queued', attempts: 0, error: null, nextAttemptAt: nowIso() })
    audit('Retried delivery', id)
    return true
  })

export const retryDeliveries = (ids: string[]) =>
  respond((): BulkOutcome => {
    const out: BulkOutcome = { done: [], failed: [] }
    for (const id of ids) {
      const d = dl().find((x) => x.id === id)
      if (!d) out.failed.push({ id, message: 'Delivery not found' })
      else if (d.status !== 'failed') out.failed.push({ id, message: 'Only failed deliveries can be retried' })
      else {
        Object.assign(d, { status: 'queued', attempts: 0, error: null, nextAttemptAt: nowIso() })
        out.done.push(id)
      }
    }
    return out
  })
