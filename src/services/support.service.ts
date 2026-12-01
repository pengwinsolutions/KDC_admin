// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/support.service'
import * as mock from './mock/support.service'

const impl: typeof mock = LIVE ? live : mock
export const { listTickets, getSupportStats, getTicket, replyTicket, setTicketStatus, setTicketPriority, assignTicket, uploadTicketFile, ticketAttachment } = impl
