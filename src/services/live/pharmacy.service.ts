import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { allPages, listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { ListParams, OrderStatus, Paged, Pharmacy, PharmacyOrder } from '@/types'
import { nextOrderStatus } from '../mock/pharmacy.service'
import type { PharmacyInput } from '../mock/pharmacy.service'
import { localPage } from './labs.service'

export { nextOrderStatus }

/* ---------------------------------------------------------------- orders */

interface Address {
  label?: string
  line?: string
  area?: string
  city?: string | null
  pincode?: string
}

interface OrderRow {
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
  patient: { code?: string; name: string }
  lines: { medicineCode: string; name: string; qty: number; unitPrice: number }[]
  itemCount: number
  pharmacy: { code: string; name: string } | null
}

const addressText = (a: Address | null) => (a ? [a.line, a.area, [a.city, a.pincode].filter(Boolean).join(' ')].filter(Boolean).join(', ') : '')

const toOrder = (o: OrderRow): PharmacyOrder => ({
  id: o.id,
  patientId: o.patient.code ?? '',
  patientName: o.patient.name,
  pharmacyId: o.pharmacy?.code ?? '',
  pharmacyName: o.pharmacy?.name ?? 'Not assigned',
  lines: o.lines.map((l) => ({ medicineId: l.medicineCode, name: l.name, qty: l.qty, price: l.unitPrice })),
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
})

/** GET /admin/pharmacy/orders */
export function listOrders(params: ListParams): Promise<Paged<PharmacyOrder>> {
  return pagedList(params, async (p) =>
    mapPage(await api.get<Paged<OrderRow>>('/admin/pharmacy/orders', listQuery(p, { sort: { id: null, patientName: null, itemCount: null, status: null } })), toOrder),
  )
}

/** GET /admin/pharmacy/orders/stats */
export async function getPharmacyStats(): Promise<{ active: number; rxPending: number; delivered: number; partners: number }> {
  const s = await api.get<{ activeOrders: number; prescriptionsToVerify: number; delivered: number; activePartners: number }>('/admin/pharmacy/orders/stats')
  return { active: s.activeOrders, rxPending: s.prescriptionsToVerify, delivered: s.delivered, partners: s.activePartners }
}

/**
 * POST /admin/pharmacy/orders/:code/advance: one step along placed → confirmed →
 * packed → out_for_delivery → delivered. The server needs more than the panel's
 * button sends at two steps, and says so (422): confirming an order with no
 * partner pharmacy needs the pharmacy, and going out for delivery needs the
 * rider's name and mobile. The demo made up a rider; this never does.
 */
export async function advanceOrder(id: string, details: { pharmacyCode?: string; riderName?: string; riderMobile?: string } = {}): Promise<PharmacyOrder> {
  return toOrder(await api.post<OrderRow>(`/admin/pharmacy/orders/${encodeURIComponent(id)}/advance`, details))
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

interface PharmacyRow {
  id: string
  name: string
  city: string
  locality: string
  licenceNo: string
  gstin: string
  phone: string
  coverageKm: number
  commissionPct: number | null
  rating: number | null
  status: Pharmacy['status']
}

/** Partners with no commission of their own use the platform default (null); the form shows 0 and must not save that as 0%. */
const defaultCommission = new Set<string>()

const toPharmacy = (p: PharmacyRow): Pharmacy => {
  if (p.commissionPct === null) defaultCommission.add(p.id)
  else defaultCommission.delete(p.id)
  return {
    id: p.id,
    name: p.name,
    city: p.city,
    locality: p.locality,
    licence: p.licenceNo,
    gstin: p.gstin,
    phone: p.phone,
    rating: Number(p.rating ?? 0),
    coverageKm: p.coverageKm,
    commissionPct: Number(p.commissionPct ?? 0),
    status: p.status,
  }
}

/** GET /admin/pharmacies (whole list; city, sort and paging applied here: the server filters only by status and search). */
export async function listPharmacies(params: ListParams): Promise<Paged<Pharmacy>> {
  const page = await allPages((p, limit) => api.get<Paged<PharmacyRow>>('/admin/pharmacies', { page: p, limit, q: params.q?.trim() || undefined, status: params.filters?.status || undefined }), 5000)
  return localPage(page.rows.map(toPharmacy), { ...params, filters: { city: params.filters?.city } })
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
  if (input.commissionPct !== undefined && !(code && defaultCommission.has(code) && Number(input.commissionPct) === 0)) out.commissionPct = Number(input.commissionPct)
  return out
}

/** POST /admin/pharmacies */
export async function createPharmacy(input: PharmacyInput): Promise<Pharmacy> {
  return toPharmacy(await api.post<PharmacyRow>('/admin/pharmacies', body(null, input)))
}

/** PATCH /admin/pharmacies/:code */
export async function updatePharmacy(id: string, input: Partial<PharmacyInput>): Promise<Pharmacy> {
  return toPharmacy(await api.patch<PharmacyRow>(`/admin/pharmacies/${encodeURIComponent(id)}`, body(id, input)))
}

/** Partners are never deleted (orders point to them): removing one deactivates it, so it gets no new orders. */
export async function deletePharmacy(id: string): Promise<boolean> {
  if (!id) throw new ApiError('Pharmacy not found.', 404)
  await api.patch(`/admin/pharmacies/${encodeURIComponent(id)}`, { status: 'inactive' })
  return true
}
