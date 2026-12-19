import type { ListParams, SupportTicket, TicketPriority, TicketStatus } from '@/types'
import { DAY, nowIso } from '@/lib/clock'
import { actorName, audit, byId, commit, db, query, respond } from './core'

/** As the server: 90 days to answer a data-rights request, until it's resolved or closed. */
const withDue = (t: SupportTicket): SupportTicket => ({
  ...t,
  dueAt: t.category === 'Account & Privacy' && !['resolved', 'closed'].includes(t.status) ? new Date(Date.parse(t.createdAt) + 90 * DAY).toISOString() : null,
})

/** GET /v1/support/tickets */
export const listTickets = (params: ListParams) =>
  respond(() => query(db().tickets.map(withDue), params, {
    search: ['id', 'subject', 'requesterName', 'assignee'],
    filter: { assigned: (r, v) => (v === 'yes') === Boolean(r.assignee) },
  }))

/** GET /v1/support/stats */
export const getSupportStats = () =>
  respond(() => {
    const all = db().tickets
    const n = (s: TicketStatus) => all.filter((t) => t.status === s).length
    return { open: n('open'), inProgress: n('in_progress'), waiting: n('waiting'), resolved: n('resolved'), unassigned: all.filter((t) => t.status === 'open' && !t.assignee).length, urgent: all.filter((t) => t.priority === 'Urgent' && !['resolved', 'closed'].includes(t.status)).length }
  })

/** GET /v1/support/tickets/:id */
export const getTicket = (id: string) => respond(() => withDue(byId(db().tickets, id)))

function patch(id: string, action: string, fn: (t: SupportTicket) => void) {
  return respond(() => {
    const row = byId(db().tickets, id)
    fn(row)
    row.updatedAt = nowIso()
    commit('tickets')
    audit(action, id)
    return row
  })
}

/** POST /v1/support/tickets/:id/messages */
// Demo data keeps no files, so attachments are dropped.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- same signature as the live service
export const replyTicket = (id: string, text: string, internal: boolean, attachments: number[] = []) =>
  patch(id, internal ? 'Added internal note' : 'Replied to ticket', (t) => {
    t.thread.push({ id: `m${t.thread.length + 1}`, from: internal ? 'note' : 'support', name: `${actorName().split(' ')[0]} · KDC+ Support`, at: nowIso(), text })
    if (!internal && t.status === 'open') t.status = 'in_progress'
  })

/** PATCH /v1/support/tickets/:id */
export const setTicketStatus = (id: string, status: TicketStatus) => patch(id, `Set ticket status to ${status}`, (t) => { t.status = status })
export const setTicketPriority = (id: string, priority: TicketPriority) => patch(id, `Set ticket priority to ${priority}`, (t) => { t.priority = priority })
export const assignTicket = (id: string, assignee: string | null) => patch(id, assignee ? `Assigned ticket to ${assignee}` : 'Unassigned ticket', (t) => { t.assignee = assignee ?? undefined })

/** Demo data has no files: attaching and opening attachments need the live backend. */
type Uploaded = { id: number; name: string; mime: string; sizeBytes: number }
export const uploadTicketFile: (file: File) => Promise<Uploaded> = () => Promise.reject(new Error('Attachments need the live backend.'))
export const ticketAttachment: (id: string, fileId: number) => Promise<{ blob: Blob; name: string | null }> = () => Promise.reject(new Error('Attachments need the live backend.'))
