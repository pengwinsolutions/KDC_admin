import type { Campaign, ListParams } from '@/types'
import { nowIso } from '@/lib/clock'
import { audit, byId, commit, db, nextId, query, respond } from './core'

/** GET /v1/notifications */
export const listNotifications = (params: ListParams) =>
  respond(() => query(db().notifications, params, {
    search: ['title', 'body', 'category'],
    filter: { read: (r, v) => (v === 'unread') === r.unread },
  }))

/** POST /v1/notifications/:id/read */
export const setRead = (id: string, unread: boolean) =>
  respond(() => {
    byId(db().notifications, id).unread = unread
    commit('notifications')
    return true
  })

/** POST /v1/notifications/read-all */
export const markAllRead = () =>
  respond(() => {
    db().notifications.forEach((n) => (n.unread = false))
    commit('notifications')
    return true
  })

/** DELETE /v1/notifications/:id */
export const deleteNotification = (id: string) =>
  respond(() => {
    const d = db()
    d.notifications = d.notifications.filter((n) => n.id !== id)
    commit('notifications')
    return true
  })

/** GET /v1/campaigns */
export const listCampaigns = (params: ListParams) =>
  respond(() => query(db().campaigns, params, { search: ['id', 'title', 'audience'] }))

/** POST /v1/campaigns */
export const createCampaign = (input: Omit<Campaign, 'id' | 'reached'>) =>
  respond(() => {
    const d = db()
    const reached = input.status === 'sent' ? (d.patients.length * 28 + d.doctors.length) : 0
    const row: Campaign = { ...input, id: nextId('KDC-CP-', d.campaigns), reached }
    d.campaigns.unshift(row)
    commit('campaigns')
    audit(input.status === 'sent' ? 'Sent campaign' : 'Created campaign', row.id)
    return row
  })

/** POST /v1/campaigns/:id/cancel */
export const cancelCampaign = (id: string) =>
  respond(() => {
    const row = byId(db().campaigns, id)
    row.status = 'cancelled'
    commit('campaigns')
    audit('Cancelled campaign', id)
    return row
  })

/** POST /v1/campaigns/:id/send */
export const sendCampaign = (id: string) =>
  respond(() => {
    const d = db()
    const row = byId(d.campaigns, id)
    row.status = 'sent'
    row.scheduledAt = nowIso()
    row.reached = d.patients.length * 28
    commit('campaigns')
    audit('Sent campaign', id)
    return row
  })

/** DELETE /v1/campaigns/:id */
export const deleteCampaign = (id: string) =>
  respond(() => {
    const d = db()
    d.campaigns = d.campaigns.filter((c) => c.id !== id)
    commit('campaigns')
    audit('Deleted campaign', id)
    return true
  })
