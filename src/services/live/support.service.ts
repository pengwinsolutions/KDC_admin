import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { ListParams, Paged, SupportTicket, TicketMessage, TicketPriority, TicketStatus } from '@/types'
import { staffIds } from './reference.service'

/** The backend's admin ticket row; the detail adds the thread (with internal notes). */
interface ApiTicket {
  id: string
  subject: string
  requesterType: string
  requesterName: string
  category: string
  priority: TicketPriority
  status: TicketStatus
  assignee: string | null
  assigneeId: number | null
  createdAt: string
  updatedAt: string
  bookingRef?: string | null
  dueAt?: string | null
  thread?: { id: number; from: TicketMessage['from']; name: string; text: string; at: string; attachments?: number[] }[]
}

/** Agents' tickets show as their own type; the panel's type lists only patients and doctors. */
const toRow = (t: ApiTicket): SupportTicket => ({
  id: t.id,
  subject: t.subject,
  requesterType: t.requesterType as SupportTicket['requesterType'],
  requesterName: t.requesterName,
  category: t.category,
  priority: t.priority,
  status: t.status,
  assignee: t.assignee ?? undefined,
  createdAt: t.createdAt,
  updatedAt: t.updatedAt,
  bookingRef: t.bookingRef ?? undefined,
  dueAt: t.dueAt,
  thread: (t.thread ?? []).map((m) => ({ id: String(m.id), from: m.from, name: m.name, at: m.at, text: m.text, attachments: m.attachments ?? [] })),
})

const path = (id: string) => `/admin/support-tickets/${encodeURIComponent(id)}`

/** GET /admin/support-tickets (assignee=any|none for the Assignment filter). */
export const listTickets = (params: ListParams): Promise<Paged<SupportTicket>> =>
  pagedList(params, async (p) =>
    mapPage(
      await api.get<Paged<ApiTicket>>(
        '/admin/support-tickets',
        listQuery(p, {
          sort: { id: 'createdAt', assignee: null },
          filters: {
            priority: (v) => ({ priority: v.toLowerCase() }),
            requesterType: (v) => ({ requesterType: v.toLowerCase() }),
            assigned: (v) => ({ assignee: v === 'no' ? 'none' : 'any' }),
          },
        }),
      ),
      toRow,
    ),
  )

/** GET /admin/support-tickets/stats. */
export async function getSupportStats() {
  const s = await api.get<{ open: number; inProgress: number; waiting: number; resolved: number; closed: number; unassigned: number; urgent: number }>('/admin/support-tickets/stats')
  return { open: s.open, inProgress: s.inProgress, waiting: s.waiting, resolved: s.resolved, unassigned: s.unassigned, urgent: s.urgent }
}

/** GET /admin/support-tickets/:code: with the thread, internal notes included. */
export async function getTicket(id: string): Promise<SupportTicket> {
  return toRow(await api.get<ApiTicket>(path(id)))
}

/**
 * POST /admin/support-tickets/:code/messages {text, internal, attachments}. A reply notifies the
 * requester; 409 once closed. Attachments are file ids from `uploadTicketFile`.
 */
export async function replyTicket(id: string, text: string, internal: boolean, attachments: number[] = []): Promise<SupportTicket> {
  return toRow(await api.post<ApiTicket>(`${path(id)}/messages`, { text, internal, ...(attachments.length ? { attachments } : {}) }))
}

/** POST /files (purpose ticket_attachment), to attach to the next reply or note. */
export const uploadTicketFile = (file: File) => api.upload(file, 'ticket_attachment')

/** GET /admin/support-tickets/:code/attachments/:fileId: a file from the thread (support.view). */
export const ticketAttachment = (id: string, fileId: number) => api.file(`${path(id)}/attachments/${fileId}`)

/** POST /admin/support-tickets/:code/status {status}. */
export async function setTicketStatus(id: string, status: TicketStatus): Promise<SupportTicket> {
  return toRow(await api.post<ApiTicket>(`${path(id)}/status`, { status }))
}

/** POST /admin/support-tickets/:code/priority {priority} (the server's values are lower case). */
export async function setTicketPriority(id: string, priority: TicketPriority): Promise<SupportTicket> {
  return toRow(await api.post<ApiTicket>(`${path(id)}/priority`, { priority: priority.toLowerCase() }))
}

/** POST /admin/support-tickets/:code/assign {assigneeId}: the panel picks a name from the support staff list; null unassigns (back to the queue). */
export async function assignTicket(id: string, assignee: string | null): Promise<SupportTicket> {
  const assigneeId = assignee === null ? null : staffIds.support.get(assignee)
  if (assigneeId === undefined) throw new ApiError(`${assignee} isn’t on the support team.`, 422)
  return toRow(await api.post<ApiTicket>(`${path(id)}/assign`, { assigneeId }))
}
