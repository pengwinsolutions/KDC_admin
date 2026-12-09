/**
 * The Partner portal's inbox: the shared /me/notifications routes (every account
 * type has its own inbox there; a pharmacy account sees only its own rows), and
 * the email preferences on /me/preferences. Live only: the demo has no pharmacy server.
 */
import { api } from '@/lib/api/http'
import type { Paged } from '@/types'

export interface PortalNotification {
  id: number
  event: string
  category: string
  title: string
  body: string
  data: { type?: string; code?: string | null; [k: string]: unknown } | null
  unread: boolean
  readAt: string | null
  createdAt: string
  group: 'Today' | 'Yesterday' | 'This week' | 'Earlier' | string
  priority: 'urgent' | 'high' | 'normal'
  actionable: boolean
}

export interface InboxSummary {
  total: number
  unread: number
  urgentUnread: number
  categories: { category: string; total: number; unread: number }[]
  action: { total: number; unread: number }
  info: { total: number; unread: number }
}

export interface InboxQuery {
  page?: number
  limit?: number
  category?: string
  filter?: 'all' | 'unread' | 'read'
}

/** The categories the backend files pharmacy notices under (events.registry.ts), in the order the filters show them. */
export const NEW_ORDERS = 'New orders'
export const CATEGORIES = [NEW_ORDERS, 'Order updates', 'Returns', 'Inventory', 'Purchasing', 'Finance', 'Compliance', 'Store settings', 'System'] as const

const N = '/me/notifications'

export const listInbox = (q: InboxQuery = {}) =>
  api.get<Paged<PortalNotification> & { unread: number }>(N, { page: q.page ?? 1, limit: q.limit ?? 25, category: q.category || undefined, filter: q.filter && q.filter !== 'all' ? q.filter : undefined })
export const getSummary = () => api.get<InboxSummary>(`${N}/summary`)
export const setRead = (id: number, read: boolean) => api.post<{ unread: number }>(`${N}/${id}/read`, { read })
export const readAll = (category?: string) => api.post<{ updated: number; unread: number }>(`${N}/read-all`, category ? { category } : {})
export const removeNotification = (id: number) => api.del<{ unread: number }>(`${N}/${id}`)

/** Which emails this person gets (the inbox always has the notice). */
export interface EmailPreferences {
  newOrders: boolean
  orderChanges: boolean
  stockAlerts: boolean
}
export const getEmailPreferences = async () => ((await api.get<{ notifications?: Partial<EmailPreferences> }>('/me/preferences'))?.notifications ?? {}) as Partial<EmailPreferences>
export const saveEmailPreferences = async (p: Partial<EmailPreferences>) => ((await api.put<{ notifications?: Partial<EmailPreferences> }>('/me/preferences', { notifications: p }))?.notifications ?? {}) as Partial<EmailPreferences>

/** Where a notification leads in the portal (null: nowhere to go). */
export function hrefOf(n: Pick<PortalNotification, 'data' | 'event'>): string | null {
  const code = typeof n.data?.code === 'string' && n.data.code ? n.data.code : null
  // Older return notices were sent as type 'pharmacy_order' with the return's code: send them to the return too.
  const type = n.event?.startsWith('pharmacy.return_') ? 'pharmacy_return' : n.data?.type
  switch (type) {
    case 'pharmacy_return':
      return code ? `/pharmacy-portal/returns/${encodeURIComponent(code)}` : '/pharmacy-portal/returns'
    case 'pharmacy_order':
    case 'order':
      return code ? `/pharmacy-portal/orders/${encodeURIComponent(code)}` : '/pharmacy-portal/orders'
    case 'inventory':
      return '/pharmacy-portal/inventory'
    // Wave 3: compliance documents (expiring, reviewed) and change-request decisions.
    case 'pharmacy_compliance':
      return '/pharmacy-portal/compliance'
    case 'pharmacy_settings':
      return '/pharmacy-portal/settings'
    case 'purchase_order':
      return code ? `/pharmacy-portal/purchase-orders/${encodeURIComponent(code)}` : '/pharmacy-portal/purchase-orders'
    case 'supplier_return':
      return code ? `/pharmacy-portal/supplier-returns/${encodeURIComponent(code)}` : '/pharmacy-portal/supplier-returns'
    case 'stock_count':
      return code ? `/pharmacy-portal/stock-counts/${encodeURIComponent(code)}` : '/pharmacy-portal/stock-counts'
    case 'medicine_request':
      return '/pharmacy-portal/medicine-requests'
    case 'pharmacy_prescription':
      return code ? `/pharmacy-portal/prescriptions/${encodeURIComponent(code)}` : '/pharmacy-portal/prescriptions'
    case 'recall':
      return code ? `/pharmacy-portal/recalls/${encodeURIComponent(code)}` : '/pharmacy-portal/recalls'
    // Settlements (ready, paid).
    case 'payout':
      return code ? `/pharmacy-portal/finance/${encodeURIComponent(code)}` : '/pharmacy-portal/finance'
    default:
      return null
  }
}

/** The button a notification offers, by what it opens. */
const ACTION_LABEL: Record<string, string> = {
  inventory: 'Review stock',
  pharmacy_compliance: 'Open compliance',
  pharmacy_settings: 'Open settings',
  purchase_order: 'View purchase order',
  supplier_return: 'View supplier return',
  stock_count: 'Review stock count',
  pharmacy_return: 'Review return',
  recall: 'View recall',
  payout: 'View settlement',
  pharmacy_prescription: 'Open prescription',
}
export const actionLabel = (n: Pick<PortalNotification, 'data' | 'event'>) =>
  ACTION_LABEL[n.event?.startsWith('pharmacy.return_') ? 'pharmacy_return' : (n.data?.type ?? '')] ?? (n.event === 'pharmacy.order_assigned' ? 'Open order' : hrefOf(n) ? 'View order' : null)
