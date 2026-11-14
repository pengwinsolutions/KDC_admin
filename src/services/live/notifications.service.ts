import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { allPages, listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { AdminNotification, Campaign, CampaignStatus, ListParams, NotificationCategory, Paged } from '@/types'

// ---------------------------------------------------------------- the admin's own inbox (/me/notifications)

interface ApiNotification {
  id: number
  category: string
  title: string
  body: string
  data: { type?: string; code?: string } | null
  unread: boolean
  createdAt: string
}

/** Where a notice about each kind of record leads in the panel. */
const SCREEN: Record<string, string> = {
  support_ticket: '/support',
  verification: '/doctors/verification',
  payment: '/finance/transactions',
  order: '/pharmacy',
  lab_booking: '/labs',
}

const toNotice = (n: ApiNotification): AdminNotification => ({
  id: String(n.id),
  category: n.category as NotificationCategory,
  title: n.title,
  body: n.body,
  at: n.createdAt,
  unread: n.unread,
  href: (n.data?.type && SCREEN[n.data.type]) || undefined,
})

const inboxPage = async (page: number, limit: number, query: Record<string, string | undefined>) =>
  mapPage(await api.get<Paged<ApiNotification>>('/me/notifications', { page, limit, ...query }), toNotice)

/**
 * GET /me/notifications: newest first. The server filters by category and unread
 * only; a search or "read only" fetches the inbox (up to 20,000) and filters here.
 */
export async function listNotifications(params: ListParams): Promise<Paged<AdminNotification>> {
  const read = params.filters?.read
  const query = { category: params.filters?.category || undefined, filter: read === 'unread' ? 'unread' : undefined }
  const q = params.q?.trim().toLowerCase()
  if (!q && read !== 'read') return pagedList(params, (p) => inboxPage(p.page, Math.min(p.pageSize, 100), query))
  let rows = (await allPages((page, limit) => inboxPage(page, limit, query))).rows
  if (read === 'read') rows = rows.filter((n) => !n.unread)
  if (q) rows = rows.filter((n) => [n.title, n.body, n.category].some((v) => v.toLowerCase().includes(q)))
  const start = (params.page - 1) * params.pageSize
  return { rows: rows.slice(start, start + params.pageSize), total: rows.length, page: params.page, pageSize: params.pageSize }
}

/** POST /me/notifications/:id/read {read}. */
export async function setRead(id: string, unread: boolean): Promise<boolean> {
  await api.post(`/me/notifications/${encodeURIComponent(id)}/read`, { read: !unread })
  return true
}

/** POST /me/notifications/read-all. */
export async function markAllRead(): Promise<boolean> {
  await api.post('/me/notifications/read-all')
  return true
}

/** DELETE /me/notifications/:id. */
export async function deleteNotification(id: string): Promise<boolean> {
  await api.del(`/me/notifications/${encodeURIComponent(id)}`)
  return true
}

// ---------------------------------------------------------------- campaigns (/admin/campaigns)

interface ApiCampaign {
  id: string
  title: string
  body: string
  audience: string
  channel: string
  status: CampaignStatus | 'sending'
  scheduledAt: string | null
  sentAt: string | null
  reached: number
  createdAt: string
}

/** "Sending" (in progress on the server) has no badge of its own in the panel; it shows as scheduled until sent. */
const toCampaign = (c: ApiCampaign): Campaign => ({
  id: c.id,
  title: c.title,
  body: c.body,
  audience: c.audience,
  channel: c.channel,
  status: c.status === 'sending' ? 'scheduled' : c.status,
  scheduledAt: c.sentAt ?? c.scheduledAt ?? c.createdAt,
  reached: c.reached,
})

/** The panel's audience labels → the server's audiences. */
const AUDIENCE: Record<string, { audience: string; city?: string }> = {
  'All patients': { audience: 'all_patients' },
  'KDC+ Plus members': { audience: 'members' },
  'Non-members': { audience: 'non_members' },
  'All doctors': { audience: 'all_doctors' },
  'Hyderabad patients': { audience: 'city_patients', city: 'Hyderabad' },
}
const CHANNEL: Record<string, string> = { Push: 'push', SMS: 'sms', Email: 'email', 'In-app': 'in_app' }

/** GET /admin/campaigns: the server filters by status only; the channel filter is applied to the page shown. */
export const listCampaigns = (params: ListParams): Promise<Paged<Campaign>> =>
  pagedList(params, async (p) => {
    const page = mapPage(await api.get<Paged<ApiCampaign>>('/admin/campaigns', listQuery(p, { sort: { title: null, audience: null, channel: null, scheduledAt: null, reached: null, status: null }, filters: { channel: null } })), toCampaign)
    const channel = p.filters?.channel
    return channel ? { ...page, rows: page.rows.filter((c) => c.channel === channel) } : page
  })

/**
 * POST /admin/campaigns. "Send now" and "Schedule" need notifications.approve.
 * Reach is counted by the server: only people who opted in to offers or updates.
 */
export async function createCampaign(input: Omit<Campaign, 'id' | 'reached'>): Promise<Campaign> {
  const audience = AUDIENCE[input.audience]
  if (!audience) throw new ApiError(`The audience “${input.audience}” isn’t available.`, 422)
  const channel = CHANNEL[input.channel]
  if (!channel) throw new ApiError(`${input.channel} campaigns aren’t supported. Not available yet.`, 501)
  const when = input.status === 'sent' ? { sendNow: true } : input.status === 'scheduled' ? { scheduledAt: input.scheduledAt } : {}
  return toCampaign(await api.post<ApiCampaign>('/admin/campaigns', { title: input.title, body: input.body, ...audience, channel, ...when }))
}

/** POST /admin/campaigns/:code/cancel (drafts and scheduled campaigns). */
export async function cancelCampaign(id: string): Promise<Campaign> {
  return toCampaign(await api.post<ApiCampaign>(`/admin/campaigns/${encodeURIComponent(id)}/cancel`))
}

/** POST /admin/campaigns/:code/send: starts sending now (needs notifications.approve). */
export async function sendCampaign(id: string): Promise<Campaign> {
  return toCampaign(await api.post<ApiCampaign>(`/admin/campaigns/${encodeURIComponent(id)}/send`))
}

/** DELETE /admin/campaigns/:code. */
export async function deleteCampaign(id: string): Promise<boolean> {
  await api.del(`/admin/campaigns/${encodeURIComponent(id)}`)
  return true
}
