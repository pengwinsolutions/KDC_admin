/**
 * A pharmacy's orders on the KDC+ backend: the partner portal (/pharmacy-portal/*) and
 * the KDC+ Store in the admin panel (/admin/store/*), which mirrors the same endpoints
 * and shapes. `storeOrdersApi(base)` binds the order calls to one of them; staff and
 * earnings are the partner portal's only. Live only: the demo has no pharmacy data.
 *
 * Orders have the admin order list's shape (see live/pharmacy.service.ts), plus the
 * detail's prescriptions and history.
 */
import { api } from '@/lib/api/http'
import type { InviteOutcome, IssuedCredentials, ListParams, Paged, PharmacyOrder, PharmacyStaff, PharmacyStaffAccessInput, PharmacyStaffInput, PharmacyStaffProfile } from '@/types'
import { inviteExtras, rowsOf, toOutcome, toStaff, type StaffRow } from './staff'
import { toCredentials, toOrder, type CredentialsReply, type OrderRow } from '../live/pharmacy.service'
import { nextOrderStatus } from '../mock/pharmacy.service'
import type { BatchPick, StoreApiBase } from './inventory'
import { toOps, type OrderOps } from './delivery'

export { nextOrderStatus }

export type RxRef = { kind: 'kdc'; code: string | null } | { kind: 'upload'; fileId: number | string; name: string | null }

export interface PortalOrder extends PharmacyOrder {
  prescriptions: RxRef[]
  history: { from: string | null; to: string; by: string | null; reason: string | null; at: string }[]
  paymentMethod: string | null
  paymentStatus: string | null
  deliverySlot: string | null
  /** pickup: the patient collects it at the store (no rider); delivery: sent to the address. */
  fulfilment: 'delivery' | 'pickup'
  riderMobile?: string
  deliveredAt: string | null
  /** Wave 2: SLA, timeline, rider, delivery attempts, declines, the prescription record (docs/pharmacy-wave2-api.md). */
  ops: OrderOps
}

type PortalRow = Omit<OrderRow, 'id' | 'patient' | 'lines'> & {
  id?: string
  code?: string
  patient?: OrderRow['patient'] | null
  lines?: OrderRow['lines']
  prescriptions?: RxRef[]
  history?: PortalOrder['history']
  paymentMethod?: string | null
  paymentStatus?: string | null
  deliverySlot?: string | null
  fulfilment?: 'delivery' | 'pickup'
  deliveredAt?: string | null
}

const toPortalOrder = (o: PortalRow): PortalOrder => ({
  // Tolerant of `code` for `id` and of a missing patient or lines, should the portal's view trim them.
  ...toOrder({ ...o, id: o.id ?? o.code ?? '', patient: o.patient ?? { name: 'Patient' }, lines: o.lines ?? [], itemCount: o.itemCount ?? (o.lines ?? []).reduce((t, l) => t + l.qty, 0) }),
  prescriptions: o.prescriptions ?? [],
  history: o.history ?? [],
  paymentMethod: o.paymentMethod ?? null,
  paymentStatus: o.paymentStatus ?? null,
  deliverySlot: o.deliverySlot ?? null,
  fulfilment: o.fulfilment ?? 'delivery',
  riderMobile: o.rider?.mobile,
  deliveredAt: o.deliveredAt ?? null,
  ops: toOps(o),
})

/** A raw staff order view (from the Wave 2 calls) in the screens' shape. */
export const portalOrderOf = (row: unknown): PortalOrder => toPortalOrder(row as PortalRow)

const path = (b: StoreApiBase, code: string) => `${b}/orders/${encodeURIComponent(code)}`

export interface PortalStats {
  byStatus: Record<string, number>
  today: { orders: number; delivered: number; cashCollected: number }
  /** Stock alerts (Phase 1); null from a server without inventory. */
  inventory: { lowStock: number; expired: number; expiring30: number } | null
}

/** GET {base}/stats */
async function getStats(b: StoreApiBase): Promise<PortalStats> {
  const s = await api.get<Partial<PortalStats>>(`${b}/stats`)
  const inv = s.inventory
  return {
    byStatus: s.byStatus ?? {},
    today: { orders: Number(s.today?.orders ?? 0), delivered: Number(s.today?.delivered ?? 0), cashCollected: Number(s.today?.cashCollected ?? 0) },
    inventory: inv ? { lowStock: Number(inv.lowStock ?? 0), expired: Number(inv.expired ?? 0), expiring30: Number(inv.expiring30 ?? 0) } : null,
  }
}

/** Partner portal order queues worked out by the server (Wave 3): past an SLA now, a failed delivery attempt. */
export const PORTAL_ORDER_QUEUES = ['late', 'delivery_failed'] as const

/**
 * GET {base}/orders?status=&queue=&q=&page=&limit= (the server sorts, newest first). In the Partner portal a
 * `status` filter of `late` or `delivery_failed` is sent as the server-side `queue`; the KDC+ Store keeps `status`.
 */
async function listOrders(b: StoreApiBase, params: ListParams): Promise<Paged<PortalOrder> & { totals: { orders: number; value: number } | null }> {
  const sort = params.sort && ['placedAt', 'total'].includes(params.sort.key) ? `${params.sort.key}:${params.sort.dir}` : undefined
  const wanted = params.filters?.status || undefined
  const queue = b === '/pharmacy-portal' && wanted && (PORTAL_ORDER_QUEUES as readonly string[]).includes(wanted) ? wanted : undefined
  const page = await api.get<Paged<PortalRow> & { totals?: { orders?: number; value?: number } }>(`${b}/orders`, { status: queue ? undefined : wanted, queue, rx: params.filters?.rx || undefined, q: params.q?.trim().slice(0, 100) || undefined, sort, page: params.page, limit: Math.min(params.pageSize, 100) })
  return { rows: page.rows.map(toPortalOrder), total: page.total, page: page.page, pageSize: page.pageSize, totals: page.totals ? { orders: Number(page.totals.orders ?? page.total), value: Number(page.totals.value ?? 0) } : null }
}

async function getOrder(b: StoreApiBase, code: string): Promise<PortalOrder> {
  return toPortalOrder(await api.get<PortalRow>(path(b, code)))
}

/** An uploaded prescription's file, for the viewer. */
function prescriptionFile(b: StoreApiBase, code: string, fileId: number | string) {
  return api.file(`${path(b, code)}/prescriptions/${encodeURIComponent(String(fileId))}/content`)
}

/** Approves the uploaded prescription; the pharmacy then confirms the order with the normal advance. */
async function verifyOrder(b: StoreApiBase, code: string): Promise<PortalOrder> {
  return toPortalOrder(await api.post<PortalRow>(`${path(b, code)}/verify`, { approve: true }))
}

/** Rejects the prescription, which cancels the order (and refunds it). */
async function rejectPrescription(b: StoreApiBase, code: string, note: string): Promise<PortalOrder> {
  return toPortalOrder(await api.post<PortalRow>(`${path(b, code)}/verify`, { approve: false, ...(note.trim() ? { note: note.trim().slice(0, 255) } : {}) }))
}

/**
 * One step along placed → confirmed → packed → out_for_delivery → delivered; going out needs the rider, delivering the
 * patient's 4-digit delivery code (`otp`: wrong 422 errors.otp; the 5th wrong code locks it, 409). Never sends pharmacyCode (the server refuses it here).
 * Packing may override the FEFO allocation with `batches` (per order item, quantities summing to the line's).
 */
async function advanceOrder(b: StoreApiBase, code: string, details: { riderName?: string; riderMobile?: string; batches?: BatchPick[]; otp?: string } = {}): Promise<PortalOrder> {
  const { batches, ...rest } = details
  const id = (v: string) => (/^\d+$/.test(v) ? Number(v) : v)
  const body = batches?.length ? { ...rest, batches: batches.map((b) => ({ orderItemId: id(b.orderItemId), batchId: id(b.batchId), qty: b.qty })) } : rest
  return toPortalOrder(await api.post<PortalRow>(`${path(b, code)}/advance`, body))
}

async function cancelOrder(b: StoreApiBase, code: string, reason: string): Promise<PortalOrder> {
  return toPortalOrder(await api.post<PortalRow>(`${path(b, code)}/cancel`, { reason: reason.trim() || 'Cancelled by the pharmacy' }))
}

/* ---------------------------------------------------------------- staff (staff.view / staff.edit) */

/** GET {base}/staff */
export async function listStaff(): Promise<PharmacyStaff[]> {
  return rowsOf(await api.get<StaffRow[] | { rows: StaffRow[] }>('/pharmacy-portal/staff')).map(toStaff)
}

/** POST {base}/staff {name, email, mobile?, preset?, permissions?, designation?, reg…}: invites an employee with a 72-hour link (returned when email can't go out). Permissions left out: the preset's defaults. */
export async function inviteStaff(input: Omit<PharmacyStaffInput, 'role'>): Promise<InviteOutcome | null> {
  const r = await api.post<{ invitation?: InviteOutcome }>('/pharmacy-portal/staff', { name: input.name, email: input.email, ...(input.mobile ? { mobile: input.mobile } : {}), ...inviteExtras({ ...input, role: 'employee' }) })
  return toOutcome(r?.invitation)
}

/** POST /pharmacy-portal/staff/credentials: an employee's login (user ID = email) with a temporary password (left out: generated); they change it at first sign-in. The password comes back once. */
export async function createStaffLogin(input: Omit<PharmacyStaffInput, 'role'> & { password?: string }): Promise<IssuedCredentials> {
  const r = await api.post<CredentialsReply>('/pharmacy-portal/staff/credentials', { name: input.name, email: input.email, ...(input.mobile ? { mobile: input.mobile } : {}), ...(input.password ? { password: input.password } : {}), ...inviteExtras({ ...input, role: 'employee' }) })
  return toCredentials(r)
}

/** POST /pharmacy-portal/staff/:id/credentials: a new temporary password for an employee, sent to them; signed out everywhere. */
export async function resetStaffPassword(id: string): Promise<IssuedCredentials> {
  return toCredentials(await api.post<CredentialsReply>(`/pharmacy-portal/staff/${encodeURIComponent(id)}/credentials`, {}))
}

/** PUT {base}/staff/:id/permissions {permissions | null}: the old coarse permissions (translated by the server). Kept for older callers; use setStaffAccess. */
export async function setStaffPermissions(id: string, permissions: string[] | null): Promise<PharmacyStaff> {
  return toStaff(await api.put<StaffRow>(`/pharmacy-portal/staff/${encodeURIComponent(id)}/permissions`, { permissions }))
}

/** PUT {base}/staff/:id/access {preset?, permissions: slug[] | null}: an employee's access (null: the preset's defaults). Applies at once. */
export async function setStaffAccess(id: string, input: PharmacyStaffAccessInput): Promise<PharmacyStaff> {
  return toStaff(await api.put<StaffRow>(`/pharmacy-portal/staff/${encodeURIComponent(id)}/access`, input))
}

/** PATCH {base}/staff/:id/profile {designation?, pharmacistRegNo?, regCouncil?, regValidUntil?} (null clears). */
export async function updateStaffProfile(id: string, profile: PharmacyStaffProfile): Promise<PharmacyStaff> {
  return toStaff(await api.patch<StaffRow>(`/pharmacy-portal/staff/${encodeURIComponent(id)}/profile`, profile))
}

/** GET /pharmacy-portal/me: what the signed-in person may do (null from a server without per-person permissions). */
export async function getMyPermissions(): Promise<string[] | null> {
  const me = await api.get<{ permissions?: string[] }>('/pharmacy-portal/me')
  return Array.isArray(me?.permissions) ? me.permissions : null
}

/** POST {base}/staff/:id/invite {shareLink}: a new link for an employee who hasn't joined yet. */
export async function resendStaffInvite(id: string, shareLink: boolean): Promise<InviteOutcome | null> {
  return toOutcome(await api.post<InviteOutcome>(`/pharmacy-portal/staff/${encodeURIComponent(id)}/invite`, { shareLink }))
}

/** DELETE {base}/staff/:id/invite */
export async function revokeStaffInvite(id: string): Promise<void> {
  await api.del(`/pharmacy-portal/staff/${encodeURIComponent(id)}/invite`)
}

export async function blockStaff(id: string): Promise<void> {
  await api.post(`/pharmacy-portal/staff/${encodeURIComponent(id)}/block`)
}

export async function activateStaff(id: string): Promise<void> {
  await api.post(`/pharmacy-portal/staff/${encodeURIComponent(id)}/activate`)
}

export interface Earnings {
  orders: number
  gross: number
  commission: number
  net: number
  rows: { date: string; orders: number; gross: number; commission: number; net: number }[]
}

/** GET {base}/earnings?from=&to= (YYYY-MM-DD). */
export async function getEarnings(from: string, to: string): Promise<Earnings> {
  const e = await api.get<Earnings>('/pharmacy-portal/earnings', { from, to })
  const n = (v: unknown) => Number(v ?? 0)
  return { orders: n(e.orders), gross: n(e.gross), commission: n(e.commission), net: n(e.net), rows: (e.rows ?? []).map((r) => ({ date: r.date, orders: n(r.orders), gross: n(r.gross), commission: n(r.commission), net: n(r.net) })) }
}

/** The order calls of one store: the partner portal's own, or the KDC+ Store's (admin). */
export function storeOrdersApi(b: StoreApiBase) {
  return {
    getStats: () => getStats(b),
    listOrders: (params: ListParams) => listOrders(b, params),
    getOrder: (code: string) => getOrder(b, code),
    prescriptionFile: (code: string, fileId: number | string) => prescriptionFile(b, code, fileId),
    verifyOrder: (code: string) => verifyOrder(b, code),
    rejectPrescription: (code: string, note: string) => rejectPrescription(b, code, note),
    advanceOrder: (code: string, details?: { riderName?: string; riderMobile?: string; batches?: BatchPick[]; otp?: string }) => advanceOrder(b, code, details),
    cancelOrder: (code: string, reason: string) => cancelOrder(b, code, reason),
  }
}
export type StoreOrdersApi = ReturnType<typeof storeOrdersApi>
