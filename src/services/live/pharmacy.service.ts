import { api } from '@/lib/api/http'
import { allPages, listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { InviteOutcome, IssuedCredentials, ListParams, OrderLine, OrderStatus, Paged, Pharmacy, PharmacyOrder, PharmacyStaff, PharmacyStaffAccessInput, PharmacyStaffInput, PharmacyStaffProfile } from '@/types'
import { nextOrderStatus } from '../mock/pharmacy.service'
import type { OnboardInput, OnboardResult, PartnerPharmacy, PharmacyInput } from '../mock/pharmacy.service'
import { localPage } from './labs.service'
import { inviteExtras, rowsOf, toOutcome, toStaff, type StaffRow } from '../portal/staff'
import { inventoryQuery, movementQuery, toInventoryRow, toMovement, type InventoryRow, type Movement } from '../portal/inventory'
import { toOps, type FailureReason, type NotCollectedReason, type OrderOps, type PrescriberInput } from '../portal/delivery'
import type { RxRef } from '../portal/pharmacy'
import type { OrderChange } from '../portal/returns'

export { nextOrderStatus }

/* ---------------------------------------------------------------- orders */

export interface Address {
  label?: string
  line?: string
  area?: string
  city?: string | null
  pincode?: string
  /** The contact mobile the patient gave with this address. */
  phone?: string
}

/** An order line; the detail adds the tax snapshot and the batches reserved for it. */
export interface OrderLineRow {
  id?: number | string
  orderItemId?: number | string
  medicineCode: string
  name: string
  qty: number
  unitPrice: number
  hsnCode?: string | null
  gstRate?: number | string | null
  batches?: { batchId?: number | string; batchNo: string; expiryDate?: string | null; qty: number }[]
}

const toLine = (l: OrderLineRow): OrderLine => ({
  itemId: l.orderItemId !== undefined ? String(l.orderItemId) : l.id !== undefined ? String(l.id) : undefined,
  medicineId: l.medicineCode,
  name: l.name,
  qty: l.qty,
  price: l.unitPrice,
  hsnCode: l.hsnCode ?? null,
  gstRate: l.gstRate === null || l.gstRate === undefined ? null : Number(l.gstRate),
  batches: l.batches?.map((b) => ({ batchId: b.batchId !== undefined ? String(b.batchId) : undefined, batchNo: b.batchNo, expiryDate: b.expiryDate ? String(b.expiryDate).slice(0, 10) : null, qty: Number(b.qty) })),
})

export interface OrderRow {
  id: string
  status: string
  bill: { subtotal: number; memberSaving: number; deliveryFee: number; total: number }
  address: Address | null
  rxRequired: boolean
  rxVerified: boolean
  rider: { name: string; mobile: string } | null
  placedAt: string | null
  createdAt: string
  cancellation: { reason: string | null } | null
  patient: { code?: string; name: string; mobile?: string | null }
  lines: OrderLineRow[]
  itemCount: number
  pharmacy: { code: string; name: string } | null
}

export const addressText = (a: Address | null) => (a ? [a.line, a.area, [a.city, a.pincode].filter(Boolean).join(' ')].filter(Boolean).join(', ') : '')

/** An admin order row with the Wave 2 fields (SLA, attempts, declines…); read them with `opsOf`. */
export type AdminPharmacyOrder = PharmacyOrder & { ops: OrderOps; prescriptions: RxRef[]; paymentMethod: string | null; paymentStatus: string | null; paidVia: string | null; deliverySlot: string | null; history: OrderHistoryRow[]; fulfilment: 'delivery' | 'pickup' }

/** One status-history row (the detail only): who moved it and why ("Assigned by KDC+ to …", "Paid via …"). */
export type OrderHistoryRow = { from: string | null; to: string; by: string | null; reason: string | null; at: string }

/** The Wave 2 fields of an order from the live server (null from the demo, or a row without them). */
export const opsOf = (o: PharmacyOrder): OrderOps | null => (o as Partial<AdminPharmacyOrder>).ops ?? null

export const toOrder = (o: OrderRow): AdminPharmacyOrder => ({
  id: o.id,
  patientId: o.patient.code ?? '',
  patientName: o.patient.name,
  patientMobile: o.patient.mobile || undefined,
  patientPhone: o.address?.phone || undefined,
  pharmacyId: o.pharmacy?.code ?? '',
  pharmacyName: o.pharmacy?.name ?? 'Not assigned',
  lines: o.lines.map(toLine),
  itemCount: o.itemCount,
  subtotal: o.bill.subtotal,
  memberSaving: o.bill.memberSaving,
  delivery: o.bill.deliveryFee,
  total: o.bill.total,
  // pending_payment (still in checkout) also appears; the badge shows it as it is.
  status: o.status as OrderStatus,
  rxRequired: o.rxRequired,
  rxVerified: o.rxVerified,
  placedAt: o.placedAt ?? o.createdAt,
  address: addressText(o.address),
  rider: o.rider?.name,
  cancelReason: o.cancellation?.reason ?? undefined,
  ops: toOps(o),
  // The detail lists the order's prescriptions (KDC+ codes or uploaded files); list rows have none.
  prescriptions: (o as { prescriptions?: RxRef[] }).prescriptions ?? [],
  paymentMethod: (o as { paymentMethod?: string | null }).paymentMethod ?? null,
  paymentStatus: (o as { paymentStatus?: string | null }).paymentStatus ?? null,
  paidVia: (o as { paidVia?: string | null }).paidVia ?? null,
  deliverySlot: (o as { deliverySlot?: string | null }).deliverySlot ?? null,
  fulfilment: (o as { fulfilment?: 'delivery' | 'pickup' }).fulfilment ?? 'delivery',
  // The detail only (list rows have none).
  history: (o as { history?: OrderHistoryRow[] }).history ?? [],
})

/** GET /admin/pharmacy/orders (`filters.queue`: handed_back | late | delivery_failed, sent as it is; unassigned → ?unassigned=true). */
export function listOrders(params: ListParams): Promise<Paged<PharmacyOrder>> {
  return pagedList(params, async (p) =>
    mapPage(await api.get<Paged<OrderRow>>('/admin/pharmacy/orders', listQuery(p, { sort: { id: null, patientName: null, itemCount: null, status: null }, filters: { queue: (v) => (v === 'unassigned' ? { unassigned: 'true' } : { queue: v }) } })), toOrder),
  )
}

/** GET /admin/pharmacy/orders/stats */
export async function getPharmacyStats(): Promise<{ active: number; rxPending: number; delivered: number; partners: number; handedBack: number; late: number; unassigned: number }> {
  const s = await api.get<{ activeOrders: number; prescriptionsToVerify: number; delivered: number; activePartners: number; handedBack?: number; late?: number; unassigned?: number }>('/admin/pharmacy/orders/stats')
  return { active: s.activeOrders, rxPending: s.prescriptionsToVerify, delivered: s.delivered, partners: s.activePartners, handedBack: Number(s.handedBack ?? 0), late: Number(s.late ?? 0), unassigned: Number(s.unassigned ?? 0) }
}

/* ---------------------------------------------------------------- Wave 2 (live only) */

/** POST /admin/pharmacy/orders/:code/delivery-failed (pharmacy.approve): out_for_delivery → delivery_failed, for an order its pharmacy can't act on (e.g. deactivated). */
export async function adminRecordFailedDelivery(id: string, reason: FailureReason, note?: string): Promise<AdminPharmacyOrder> {
  return toOrder(await api.post<OrderRow>(`/admin/pharmacy/orders/${encodeURIComponent(id)}/delivery-failed`, { reason, ...(note?.trim() ? { note: note.trim().slice(0, 255) } : {}) }))
}

/** POST /admin/pharmacy/orders/:code/not-collected (pharmacy.approve): a pickup order ready for pickup the patient never collected → cancelled (stock back, online payment refunded). */
export async function adminMarkNotCollected(id: string, reason: NotCollectedReason, note?: string): Promise<AdminPharmacyOrder> {
  return toOrder(await api.post<OrderRow>(`/admin/pharmacy/orders/${encodeURIComponent(id)}/not-collected`, { reason, ...(note?.trim() ? { note: note.trim().slice(0, 255) } : {}) }))
}

/** POST /admin/pharmacy/orders/:code/return-to-store (pharmacy.approve): delivery_failed → returned (stock back on the shelf, online payment refunded). */
export async function adminReturnToStore(id: string, note?: string): Promise<AdminPharmacyOrder> {
  return toOrder(await api.post<OrderRow>(`/admin/pharmacy/orders/${encodeURIComponent(id)}/return-to-store`, note?.trim() ? { note: note.trim().slice(0, 255) } : {}))
}

/** POST /admin/pharmacy/orders/:code/delivery-code/reset (pharmacy.edit): out for delivery only; a new code goes to the patient. */
export async function resetDeliveryCode(id: string): Promise<AdminPharmacyOrder> {
  return toOrder(await api.post<OrderRow>(`/admin/pharmacy/orders/${encodeURIComponent(id)}/delivery-code/reset`))
}

/** PATCH /admin/pharmacy/orders/:code/prescriber (pharmacy.approve): null clears a field. */
export async function updateOrderPrescriber(id: string, input: PrescriberInput): Promise<AdminPharmacyOrder> {
  return toOrder(await api.patch<OrderRow>(`/admin/pharmacy/orders/${encodeURIComponent(id)}/prescriber`, input))
}

/** GET /admin/pharmacy/orders/:code/proof/:fileId/content */
export const orderProofFile = (id: string, fileId: number) => api.file(`/admin/pharmacy/orders/${encodeURIComponent(id)}/proof/${fileId}/content`)

/**
 * POST /admin/pharmacy/orders/:code/advance: one step along placed → confirmed →
 * packed → out_for_delivery → delivered. The server needs more than the panel's
 * button sends at two steps, and says so (422): confirming an order with no
 * partner pharmacy needs the pharmacy, and going out for delivery needs the
 * rider's name and mobile, and delivering needs the patient's 4-digit delivery code
 * (`otp`; wrong 422 errors.otp, the 5th wrong code locks it until it is reset).
 * The demo made up a rider; this never does.
 */
export async function advanceOrder(id: string, details: { pharmacyCode?: string; riderName?: string; riderMobile?: string; otp?: string } = {}): Promise<PharmacyOrder> {
  return toOrder(await api.post<OrderRow>(`/admin/pharmacy/orders/${encodeURIComponent(id)}/advance`, details))
}

/** GET /admin/pharmacy/orders/:code: the detail, with each item's HSN, GST rate and reserved batches. */
/** POST /admin/pharmacy/orders/:code/reveal-contact (pharmacy.view): the patient's full mobile behind the masked one. Audited. */
export const revealOrderPatientContact = (id: string) => api.post<{ name: string | null; mobile: string | null }>(`/admin/pharmacy/orders/${encodeURIComponent(id)}/reveal-contact`)

export async function getOrder(id: string): Promise<PharmacyOrder> {
  return toOrder(await api.get<OrderRow>(`/admin/pharmacy/orders/${encodeURIComponent(id)}`))
}

/**
 * POST /admin/pharmacy/orders/:code/assign {pharmacyCode}: hands a placed, confirmed or packed order to a partner, without moving it on.
 * The server reserves the stock from that pharmacy's batches; short stock is a 409 with `errors.pharmacyCode`.
 */
export async function assignOrder(id: string, pharmacyCode: string): Promise<PharmacyOrder> {
  return toOrder(await api.post<OrderRow>(`/admin/pharmacy/orders/${encodeURIComponent(id)}/assign`, { pharmacyCode }))
}

/** GET /admin/pharmacy/orders/:code/prescriptions/:fileId/content: an uploaded prescription, for the viewer. */
export const orderPrescriptionFile = (id: string, fileId: number | string) => api.file(`/admin/pharmacy/orders/${encodeURIComponent(id)}/prescriptions/${encodeURIComponent(String(fileId))}/content`)

/** GET /admin/pharmacy/orders/:code/changes: the substitutions and quantity changes the pharmacy proposed (read-only here). */
export async function listAdminOrderChanges(id: string): Promise<OrderChange[]> {
  const r = await api.get<OrderChange[] | { rows: OrderChange[] }>(`/admin/pharmacy/orders/${encodeURIComponent(id)}/changes`)
  return Array.isArray(r) ? r : (r?.rows ?? [])
}

/** POST /admin/pharmacy/orders/:code/verify {approve: false, note}: rejects the prescription, which cancels the order (and refunds it). */
export async function rejectPrescription(id: string, note: string): Promise<PharmacyOrder> {
  return toOrder(await api.post<OrderRow>(`/admin/pharmacy/orders/${encodeURIComponent(id)}/verify`, { approve: false, note: note.trim().slice(0, 255) }))
}

/** POST /admin/pharmacy/orders/:code/verify {approve: true}: the pharmacist's check of an uploaded prescription. */
export async function verifyPrescription(id: string): Promise<PharmacyOrder> {
  return toOrder(await api.post<OrderRow>(`/admin/pharmacy/orders/${encodeURIComponent(id)}/verify`, { approve: true }))
}

/** POST /admin/pharmacy/orders/:code/cancel: refunds whatever was paid online. */
export async function cancelOrder(id: string, reason: string): Promise<PharmacyOrder> {
  return toOrder(await api.post<OrderRow>(`/admin/pharmacy/orders/${encodeURIComponent(id)}/cancel`, { reason: reason?.trim() || 'Cancelled by KDC+' }))
}

/* ---------------------------------------------------------------- partners */

/** Onboarding pharmacies (status onboarding / in_review) may have no licence, GSTIN, phone, city or locality yet. */
interface PharmacyRow {
  id: string
  name: string
  city: string | null
  locality: string | null
  licenceNo: string | null
  gstin: string | null
  phone: string | null
  coverageKm: number | null
  commissionPct: number | null
  rating: number | null
  status: Pharmacy['status']
  legalName?: string | null
  addressLine?: string | null
  pincode?: string | null
  state?: string | null
  dlValidUntil?: string | null
  pharmacistName?: string | null
  pharmacistRegNo?: string | null
  nearExpiryDays?: number | null
  minShelfLifeDays?: number | null
  defaultReorderLevel?: number | null
  invoicePrefix?: string | null
  // Wave 3 (docs/pharmacy-wave3-api.md)
  email?: string | null
  location?: { lat: number | string; lng: number | string } | null
  requirePharmacistReg?: boolean
  acceptingOrders?: boolean
  pausedUntil?: string | null
  pauseReason?: string | null
  complianceHoldAt?: string | null
  complianceHoldReason?: string | null
  // Self-service onboarding
  onboardingSubmittedAt?: string | null
  onboardingNote?: string | null
  approvedAt?: string | null
}

/** The Phase 1 seller-of-record fields: text as text, numbers as numbers, absent as absent. */
const PARTNER_TEXT = ['legalName', 'addressLine', 'pincode', 'state', 'pharmacistName', 'pharmacistRegNo', 'invoicePrefix'] as const
const PARTNER_NUMBERS = ['nearExpiryDays', 'minShelfLifeDays', 'defaultReorderLevel'] as const

/** Partners with no commission of their own (null) use the platform default: `commissionDefault`, with commissionPct 0. */
const toPharmacy = (p: PharmacyRow): PartnerPharmacy => {
  return {
    id: p.id,
    name: p.name ?? '',
    city: p.city ?? '',
    locality: p.locality ?? '',
    licence: p.licenceNo ?? '',
    gstin: p.gstin ?? '',
    phone: p.phone ?? '',
    rating: Number(p.rating ?? 0),
    coverageKm: Number(p.coverageKm ?? 0),
    commissionPct: Number(p.commissionPct ?? 0),
    commissionDefault: p.commissionPct === null,
    status: p.status,
    ...Object.fromEntries(PARTNER_TEXT.filter((k) => p[k] !== undefined && p[k] !== null).map((k) => [k, String(p[k])])),
    ...Object.fromEntries(PARTNER_NUMBERS.filter((k) => p[k] !== undefined && p[k] !== null).map((k) => [k, Number(p[k])])),
    dlValidUntil: p.dlValidUntil ? String(p.dlValidUntil).slice(0, 10) : null,
    email: p.email ?? null,
    lat: p.location ? Number(p.location.lat) : null,
    lng: p.location ? Number(p.location.lng) : null,
    requirePharmacistReg: Boolean(p.requirePharmacistReg),
    acceptingOrders: p.acceptingOrders !== false,
    pausedUntil: p.pausedUntil ?? null,
    pauseReason: p.pauseReason ?? null,
    complianceHoldAt: p.complianceHoldAt ?? null,
    complianceHoldReason: p.complianceHoldReason ?? null,
    onboardingSubmittedAt: p.onboardingSubmittedAt ?? null,
    onboardingNote: p.onboardingNote ?? null,
    approvedAt: p.approvedAt ?? null,
  }
}

/** GET /admin/pharmacies (whole list; city, sort and paging applied here: the server filters only by status and search). */
export async function listPharmacies(params: ListParams): Promise<Paged<Pharmacy>> {
  const page = await allPages((p, limit) => api.get<Paged<PharmacyRow>>('/admin/pharmacies', { page: p, limit, q: params.q?.trim() || undefined, status: params.filters?.status || undefined }), 5000)
  return localPage(page.rows.map(toPharmacy), { ...params, filters: { city: params.filters?.city } })
}

/** Self-onboarded pharmacies that submitted their details and wait for KDC+ (oldest first by the caller). */
export async function listPharmaciesInReview(limit = 100): Promise<Paged<PartnerPharmacy>> {
  const r = await api.get<Paged<PharmacyRow>>('/admin/pharmacies', { status: 'in_review', page: 1, limit })
  return { ...r, rows: (r.rows ?? []).map(toPharmacy) }
}

function body(code: string | null, input: Partial<PharmacyInput>) {
  const out: Record<string, unknown> = {}
  if (input.name !== undefined) out.name = input.name
  if (input.city !== undefined) out.city = input.city
  if (input.locality !== undefined) out.locality = input.locality
  if (input.licence !== undefined) out.licenceNo = input.licence
  if (input.gstin !== undefined) out.gstin = String(input.gstin).toUpperCase().replace(/\s+/g, '')
  if (input.phone !== undefined) out.phone = input.phone
  if (input.coverageKm !== undefined) out.coverageKm = Number(input.coverageKm)
  if (input.status !== undefined) out.status = input.status
  // null: back to the platform default (left out on create, where that is the default).
  const commission = input.commissionPct as number | null | undefined
  if (commission === null) {
    if (code) out.commissionPct = null
  } else if (commission !== undefined) out.commissionPct = Number(commission)
  // Blank optional text clears it on edit (null) and is left out on create.
  for (const k of PARTNER_TEXT) {
    const v = input[k]
    if (v === undefined) continue
    const t = k === 'invoicePrefix' ? String(v).trim().toUpperCase() : String(v).trim()
    if (t) out[k] = t
    // The invoice prefix always has a value (the server makes one from the code).
    else if (code && k !== 'invoicePrefix') out[k] = null
  }
  for (const k of PARTNER_NUMBERS) if (input[k] !== undefined && String(input[k]) !== '') out[k] = Number(input[k])
  if (input.dlValidUntil !== undefined) {
    if (input.dlValidUntil) out.dlValidUntil = input.dlValidUntil
    else if (code) out.dlValidUntil = null
  }
  // Wave 3: contact email and map position (sent together; blank clears on edit), the pharmacist rule.
  if (input.email !== undefined) {
    const e = String(input.email ?? '').trim().toLowerCase()
    if (e) out.email = e
    else if (code) out.email = null
  }
  if (input.lat !== undefined || input.lng !== undefined) {
    const has = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== ''
    if (has(input.lat) && has(input.lng)) {
      out.lat = Math.round(Number(input.lat) * 1e6) / 1e6
      out.lng = Math.round(Number(input.lng) * 1e6) / 1e6
    } else if (code) {
      out.lat = null
      out.lng = null
    }
  }
  if (input.requirePharmacistReg !== undefined) out.requirePharmacistReg = Boolean(input.requirePharmacistReg)
  return out
}

/** GET /admin/pharmacies/:code (partners only; the KDC+ Store has its own pages). */
export async function getPharmacy(id: string): Promise<PartnerPharmacy> {
  return toPharmacy(await api.get<PharmacyRow>(`/admin/pharmacies/${encodeURIComponent(id)}`))
}

/** POST /admin/pharmacies */
export async function createPharmacy(input: PharmacyInput): Promise<Pharmacy> {
  return toPharmacy(await api.post<PharmacyRow>('/admin/pharmacies', body(null, input)))
}

/** PATCH /admin/pharmacies/:code */
export async function updatePharmacy(id: string, input: Partial<PharmacyInput>): Promise<Pharmacy> {
  return toPharmacy(await api.patch<PharmacyRow>(`/admin/pharmacies/${encodeURIComponent(id)}`, body(id, input)))
}

/* ---------------------------------------------------------------- self-service onboarding */

/**
 * POST /admin/pharmacies/onboard (pharmacy.edit) {name, city?, commissionPct?, owner{name, email, mobile?}, password?}:
 * the store (status onboarding) and its owner's login; the pharmacy fills in everything else from its portal.
 * The temporary password comes back once (left out: generated).
 */
export async function onboardPharmacy(input: OnboardInput): Promise<OnboardResult> {
  const r = await api.post<{ pharmacy: PharmacyRow; owner: StaffRow; credentials: CredentialsReply | CredentialsReply['credentials'] }>('/admin/pharmacies/onboard', {
    name: input.name.trim(),
    ...(input.city ? { city: input.city } : {}),
    ...(input.commissionPct !== null && input.commissionPct !== undefined ? { commissionPct: Number(input.commissionPct) } : {}),
    owner: { name: input.owner.name.trim(), email: input.owner.email.trim().toLowerCase(), ...(input.owner.mobile ? { mobile: input.owner.mobile } : {}) },
    ...(input.password ? { password: input.password } : {}),
  })
  const owner = toStaff(r.owner)
  // The credentials as …/staff/credentials returns them ({name, email, credentials}); a bare credentials object is accepted too.
  const c = r.credentials as Partial<CredentialsReply>
  const reply: CredentialsReply = c && typeof c === 'object' && 'credentials' in c && c.credentials ? (c as CredentialsReply) : { name: owner.name, email: owner.email, credentials: r.credentials as CredentialsReply['credentials'] }
  return { pharmacy: toPharmacy(r.pharmacy), owner, credentials: toCredentials(reply) }
}

/** POST /admin/pharmacies/:code/onboarding/approve (pharmacy.approve) {note?}: in_review → active (409 otherwise; 422 lists what's missing or unverified). */
export async function approveOnboarding(code: string, note?: string): Promise<PartnerPharmacy> {
  return toPharmacy(await api.post<PharmacyRow>(`/admin/pharmacies/${encodeURIComponent(code)}/onboarding/approve`, note?.trim() ? { note: note.trim() } : {}))
}

/** POST /admin/pharmacies/:code/onboarding/request-changes (pharmacy.approve) {note 3–500}: back to onboarding, with the note for the pharmacy. */
export async function requestOnboardingChanges(code: string, note: string): Promise<PartnerPharmacy> {
  return toPharmacy(await api.post<PharmacyRow>(`/admin/pharmacies/${encodeURIComponent(code)}/onboarding/request-changes`, { note: note.trim() }))
}

/* ---------------------------------------------------------------- partner stock (read-only mirrors) */

/** GET /admin/pharmacies/:code/inventory?q=&stock=&expiry=&page=&limit= */
export function listPartnerInventory(code: string, params: ListParams): Promise<Paged<InventoryRow>> {
  return pagedList(params, async (p) => mapPage(await api.get<Paged<Record<string, unknown>>>(`/admin/pharmacies/${encodeURIComponent(code)}/inventory`, inventoryQuery(p)), toInventoryRow))
}

/** GET /admin/pharmacies/:code/inventory/movements?… */
export function listPartnerMovements(code: string, params: ListParams): Promise<Paged<Movement>> {
  return pagedList(params, async (p) => mapPage(await api.get<Paged<Record<string, unknown>>>(`/admin/pharmacies/${encodeURIComponent(code)}/inventory/movements`, movementQuery(p)), toMovement))
}

/* ---------------------------------------------------------------- partner staff */

/** GET /admin/pharmacies/:code/staff: the store's owner(s) and employees. */
export async function listPharmacyStaff(code: string): Promise<PharmacyStaff[]> {
  return rowsOf(await api.get<StaffRow[] | { rows: StaffRow[] }>(`/admin/pharmacies/${encodeURIComponent(code)}/staff`)).map(toStaff)
}

const staffPath = (code: string, id?: string) => `/admin/pharmacies/${encodeURIComponent(code)}/staff${id ? `/${encodeURIComponent(id)}` : ''}`

/** POST /admin/pharmacies/:code/staff {name, email, mobile?, role}: a pending account and a 72-hour invitation link (returned when email can't go out). */
export async function invitePharmacyStaff(code: string, input: PharmacyStaffInput): Promise<InviteOutcome | null> {
  const r = await api.post<{ invitation?: InviteOutcome }>(staffPath(code), { name: input.name, email: input.email, role: input.role, ...(input.mobile ? { mobile: input.mobile } : {}), ...inviteExtras(input) })
  return toOutcome(r?.invitation)
}

export type CredentialsReply = { name: string | null; email: string; credentials: Omit<IssuedCredentials, 'name'> }

/** The sign-in page is this panel's own (/partner/login on the address the admin is using). */
export const toCredentials = (r: CredentialsReply): IssuedCredentials => ({
  ...r.credentials,
  name: r.name ?? r.email,
  loginUrl: typeof window !== 'undefined' ? new URL('/partner/login', window.location.origin).toString() : r.credentials.loginUrl,
})

/** POST …/staff/credentials {name, email, mobile?, role, …, password? (left out: generated)}: an active login they must change at first sign-in; the password comes back once. */
export async function createPharmacyLogin(code: string, input: PharmacyStaffInput & { password?: string }): Promise<IssuedCredentials> {
  const r = await api.post<CredentialsReply>(`${staffPath(code)}/credentials`, { name: input.name, email: input.email, role: input.role, ...(input.mobile ? { mobile: input.mobile } : {}), ...(input.password ? { password: input.password } : {}), ...inviteExtras(input) })
  return toCredentials(r)
}

/** POST …/staff/:id/credentials {password?}: a new temporary password, sent; signed out everywhere. */
export async function resetPharmacyLogin(code: string, id: string, password?: string): Promise<IssuedCredentials> {
  return toCredentials(await api.post<CredentialsReply>(`${staffPath(code, id)}/credentials`, password ? { password } : {}))
}

/** POST …/staff/:id/invite {shareLink}: a new link (the old one stops working). */
export async function resendPharmacyInvite(code: string, id: string, shareLink: boolean): Promise<InviteOutcome | null> {
  return toOutcome(await api.post<InviteOutcome>(`${staffPath(code, id)}/invite`, { shareLink }))
}

/** DELETE …/staff/:id/invite: withdraws the open link. */
export async function revokePharmacyInvite(code: string, id: string): Promise<void> {
  await api.del(`${staffPath(code, id)}/invite`)
}

/** Disables (signed out everywhere, open invitation revoked) or enables a portal account, the owner's included. */
export async function setPharmacyStaffBlocked(code: string, id: string, blocked: boolean, reason?: string): Promise<void> {
  await api.post(`${staffPath(code, id)}/${blocked ? 'block' : 'activate'}`, blocked && reason ? { reason } : {})
}

/** PUT …/staff/:id/permissions {permissions | null}: the old coarse permissions (translated by the server). Kept for older callers; use setPharmacyStaffAccess. */
export async function setPharmacyStaffPermissions(code: string, id: string, permissions: string[] | null): Promise<PharmacyStaff> {
  return toStaff(await api.put<StaffRow>(`${staffPath(code, id)}/permissions`, { permissions }))
}

/** PUT …/staff/:id/access {preset?, permissions: slug[] | null}: an employee's portal access (null: the preset's defaults). */
export async function setPharmacyStaffAccess(code: string, id: string, input: PharmacyStaffAccessInput): Promise<PharmacyStaff> {
  return toStaff(await api.put<StaffRow>(`${staffPath(code, id)}/access`, input))
}

/** PATCH …/staff/:id/profile {designation?, pharmacistRegNo?, regCouncil?, regValidUntil?} (null clears). */
export async function updatePharmacyStaffProfile(code: string, id: string, profile: PharmacyStaffProfile): Promise<PharmacyStaff> {
  return toStaff(await api.patch<StaffRow>(`${staffPath(code, id)}/profile`, profile))
}

/** Signs the account out of every device (it can sign in again). */

export async function signOutPharmacyStaff(code: string, id: string): Promise<void> {
  await api.post(`${staffPath(code, id)}/sign-out`)
}
