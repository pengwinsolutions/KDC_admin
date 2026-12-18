/**
 * The patient portal's pharmacy: the medicine catalogue (/public/medicines,
 * /public/medicine-categories), placing medicine orders (POST /patient/pharmacy/orders),
 * prescription uploads (POST /files, purpose prescription_upload) and the rules the
 * patient app reads (/config/public?app=patient). The same endpoints and payloads as
 * KDC_patient_app/src/services/live/pharmacy.ts and flows-commerce.ts. Prices, stock,
 * prescription rules and the bill are the server's; what is computed here is only the
 * preview the app shows before the order is placed.
 */
import { api } from '@/lib/api/http'
import { num, type OrderView } from '@/services/portal/patient'

const enc = encodeURIComponent

/* ---------------------------------------------------------------- catalogue */

export interface MedicineView {
  code: string
  name: string
  generic: string
  salts: string[]
  brand: string
  pack: string
  strength: string | null
  mrp: number | string
  price: number | string
  discountPct: number
  rxRequired: boolean
  inStock: boolean
  category: { name: string; slug: string } | null
  photoUrl: string | null
}

export interface MedicineDetail extends MedicineView {
  about: string | null
  sideEffects: string[]
}

export interface MedicineCategory {
  name: string
  slug: string
  items: number
}

export interface Page<T> {
  rows: T[]
  total: number
  page: number
  pageSize: number
}

/** The app's search filters and the server's values for them. */
export const MEDICINE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'rx', label: 'Prescription' },
  { id: 'otc', label: 'Over the counter' },
  { id: 'in_stock', label: 'In stock' },
  { id: 'under_200', label: 'Under ₹200' },
] as const
export type MedicineFilter = (typeof MEDICINE_FILTERS)[number]['id']
export const isMedicineFilter = (v: string | null): v is MedicineFilter => MEDICINE_FILTERS.some((f) => f.id === v)

export const SEARCH_PAGE = 24

export const listMedicineCategories = () => api.get<MedicineCategory[]>('/public/medicine-categories')

export function searchMedicines(q: { text?: string; category?: string; filter?: MedicineFilter; page?: number; limit?: number }) {
  return api.get<Page<MedicineView>>('/public/medicines', {
    q: q.text?.trim() || undefined,
    category: q.category || undefined,
    filter: q.filter && q.filter !== 'all' ? q.filter : undefined,
    page: q.page ?? 1,
    limit: q.limit ?? SEARCH_PAGE,
  })
}

export const getMedicine = (code: string) => api.get<MedicineDetail>(`/public/medicines/${enc(code)}`)

/* ---------------------------------------------------------------- rules and pricing */

export interface PharmacyRules {
  deliveryFee: number
  freeDeliveryAbove: number
  /** Medicine ordering is switched on. */
  ordering: boolean
  /** Cash on delivery is offered. */
  cash: boolean
  /** Online payments are set up (Cashfree in Admin → Settings → Integrations). */
  online: boolean
  maxUploadMb: number
  uploadTypes: string[]
  supportPhone: string | null
  supportEmail: string | null
  /** Orders are collected at the store (Settings → Healthcare): no delivery fee. */
  pickup: boolean
  /** Days after delivery a return can be asked for. */
  returnWindowDays: number
}

interface PublicConfig {
  app?: { supportPhone?: string | null; supportEmail?: string | null }
  rules?: { pharmacyDeliveryFee?: number; pharmacyFreeDeliveryAbove?: number; pharmacyFulfilment?: string; pharmacyReturnWindowDays?: number }
  uploads?: { maxFileSizeMb?: number; allowedTypes?: string[] }
  features?: Record<string, boolean>
  payments?: { provider: 'cashfree'; environment: 'sandbox' | 'production' } | null
}

/** The app's defaults (services/live/doctors.ts careRules) until the server answers. */
export const DEFAULT_RULES: PharmacyRules = {
  deliveryFee: 39,
  freeDeliveryAbove: 300,
  ordering: true,
  cash: true,
  online: false,
  maxUploadMb: 10,
  uploadTypes: ['image/jpeg', 'image/png', 'image/heic', 'application/pdf'],
  supportPhone: null,
  supportEmail: null,
  pickup: false,
  returnWindowDays: 7,
}

export async function getPharmacyRules(): Promise<PharmacyRules> {
  const c = await api.get<PublicConfig>('/config/public', { app: 'patient' })
  const pickup = c.rules?.pharmacyFulfilment === 'pickup'
  return {
    deliveryFee: pickup ? 0 : (c.rules?.pharmacyDeliveryFee ?? DEFAULT_RULES.deliveryFee),
    freeDeliveryAbove: c.rules?.pharmacyFreeDeliveryAbove ?? DEFAULT_RULES.freeDeliveryAbove,
    ordering: c.features?.pharmacy !== false,
    cash: c.features?.['payments.cash'] !== false,
    online: Boolean(c.payments?.provider),
    maxUploadMb: c.uploads?.maxFileSizeMb ?? DEFAULT_RULES.maxUploadMb,
    uploadTypes: c.uploads?.allowedTypes?.length ? c.uploads.allowedTypes : DEFAULT_RULES.uploadTypes,
    supportPhone: c.app?.supportPhone ?? null,
    supportEmail: c.app?.supportEmail ?? null,
    pickup,
    returnWindowDays: c.rules?.pharmacyReturnWindowDays ?? DEFAULT_RULES.returnWindowDays,
  }
}

interface MembershipView {
  status: 'none' | 'active' | 'expired' | 'cancelled' | 'pending_payment'
  plan?: { code: string; name: string }
  rates?: Partial<Record<'consultations' | 'pharmacy' | 'diagnostics', number>>
}

/** The member rate on medicines (percent), 0 without an active KDC+ Plus membership. */
export async function getPharmacyMemberRate(): Promise<{ active: boolean; pct: number; plan: string | null }> {
  const m = await api.get<MembershipView>('/patient/membership').catch(() => null)
  const active = m?.status === 'active'
  return { active, pct: active ? (m?.rates?.pharmacy ?? 0) : 0, plan: active ? (m?.plan?.name ?? null) : null }
}

/** A price at the member rate, rounded as the app shows it. */
export const memberPrice = (amount: number, pct: number) => (pct ? Math.round(amount * (1 - pct / 100)) : amount)

/** The bill the server will charge (orders.service.ts place()): member saving on the subtotal, then delivery. */
export function pharmacyBill(subtotal: number, pct: number, rules: Pick<PharmacyRules, 'deliveryFee' | 'freeDeliveryAbove'>) {
  const memberSaving = pct ? Math.round((subtotal * pct) / 100) : 0
  const after = subtotal - memberSaving
  const deliveryFee = after >= rules.freeDeliveryAbove ? 0 : rules.deliveryFee
  return { subtotal, memberSaving, deliveryFee, total: Math.round((after + deliveryFee) * 100) / 100, toFree: deliveryFee ? Math.ceil(rules.freeDeliveryAbove - after) : 0 }
}

/** The cart as the server prices it (POST /patient/pharmacy/orders/quote): exactly what placing it would charge. */
export interface CartQuote {
  bill: { subtotal: number; memberSaving: number; deliveryFee: number; total: number }
  /** Lines the server can't sell as asked (left out of the bill), with why ("Only 2 left in stock"). */
  flagged: { code: string; name: string; problem: string }[]
  freeDeliveryAbove: number
}
interface ApiQuote {
  lines: { medicineCode: string; name: string | null; available: boolean; problem: string | null }[]
  bill: { subtotal: number | string; memberSaving: number | string; deliveryFee: number | string; total: number | string }
  freeDeliveryAbove: number | string
}
export async function quoteCart(lines: { medicineCode: string; qty: number }[]): Promise<CartQuote> {
  const q = await api.post<ApiQuote>('/patient/pharmacy/orders/quote', { lines })
  const n = (v: number | string) => Number(v) || 0
  return {
    bill: { subtotal: n(q.bill.subtotal), memberSaving: n(q.bill.memberSaving), deliveryFee: n(q.bill.deliveryFee), total: n(q.bill.total) },
    flagged: q.lines.filter((l) => !l.available).map((l) => ({ code: l.medicineCode, name: l.name ?? l.medicineCode, problem: l.problem ?? 'Not available' })),
    freeDeliveryAbove: n(q.freeDeliveryAbove),
  }
}

/* ---------------------------------------------------------------- prescriptions */

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
/** The same name, or a composition naming every salt: an equivalent medicine. */
export function sameMedicine(item: { name: string; generic: string }, m: { name: string; salts: string[] }) {
  if (norm(item.name) === norm(m.name)) return true
  const generic = norm(item.generic)
  return m.salts.length > 0 && m.salts.every((s) => generic.includes(norm(s)))
}
/** What a prescription covers (orders.service.ts covers()): an item linked to the catalogue covers only that medicine, not an equivalent. */
export const prescribedCovers = (item: { medicineCode?: string | null; name: string; generic: string }, m: { code: string; name: string; salts: string[] }) =>
  item.medicineCode ? item.medicineCode === m.code : sameMedicine(item, m)

export interface UploadedFile {
  id: number
  name: string
  mime: string
  sizeBytes: number
}

/** A prescription for this order (the server deletes it after a day unless an order uses it). */
export const uploadPrescription = (file: File) => api.upload(file, 'prescription_upload')
export const deleteUpload = (fileId: number) => api.del(`/files/${fileId}`)

/* ---------------------------------------------------------------- orders */

/** The delivery windows the server takes (pharmacy/delivery-slots.ts). */
const WINDOWS = [
  { value: 'Today, 2–5 PM', day: 0, startHour: 14, time: '2–5 PM' },
  { value: 'Today, 5–8 PM', day: 0, startHour: 17, time: '5–8 PM' },
  { value: 'Tomorrow, 9 AM–12 PM', day: 1, startHour: 9, time: '9 AM–12 PM' },
] as const
export type DeliverySlot = (typeof WINDOWS)[number]['value']
/** A window must start at least an hour after the order (time to pack and send); the server refuses later. */
const SLOT_CUTOFF_MIN = 60

const TZ = 'Asia/Kolkata'
const istParts = (d: Date) => {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', day: 'numeric', month: 'short', weekday: 'short' }).formatToParts(d)
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? ''
  return { hour: Number(get('hour')), minute: Number(get('minute')), label: `${get('weekday')}, ${get('day')} ${get('month')}` }
}

/**
 * The windows still open now (IST), with the date each falls on. Tomorrow morning is always there.
 * Seconds count, as on the server (delivery-slots.ts), so a window isn't offered for the last minute
 * the server already refuses it. `closed`: windows the server has just refused, left out.
 */
export function openDeliverySlots(now = new Date(), closed: readonly string[] = []) {
  const { hour, minute } = istParts(now)
  const secondsNow = hour * 3600 + minute * 60 + now.getUTCSeconds() + now.getUTCMilliseconds() / 1000
  return WINDOWS.filter((w) => !closed.includes(w.value) && (w.day > 0 || w.startHour * 3600 - secondsNow >= SLOT_CUTOFF_MIN * 60)).map((w) => ({
    value: w.value as DeliverySlot,
    day: w.day === 0 ? 'Today' : 'Tomorrow',
    date: istParts(new Date(now.getTime() + w.day * 86_400_000)).label,
    time: w.time,
  }))
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** The stored window ("24 Nov, 9 AM–12 PM") as people say it: "Tomorrow · 9 AM–12 PM" while that's true. */
export function deliveryWindow(stored: string, now = new Date()): string {
  const m = /^(\d{1,2}) ([A-Z][a-z]{2}), (.+)$/.exec(stored)
  if (!m) return stored.replace(', ', ' · ')
  const day = (offset: number) => {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'short' }).format(new Date(now.getTime() + offset * 86_400_000))
    return p
  }
  const date = `${Number(m[1])} ${m[2]}`
  const label = date === day(0) ? 'Today' : date === day(1) ? 'Tomorrow' : date
  return `${label} · ${m[3]}`
}

/** When the stored window ends, or null if it can't be read. */
export function windowEnd(stored: string, placedAt: string): Date | null {
  const m = /^(\d{1,2}) ([A-Z][a-z]{2}), .*?[–-]\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/.exec(stored)
  if (!m) return null
  const month = MONTHS.indexOf(m[2])
  if (month < 0) return null
  let hour = Number(m[3]) % 12
  if (m[5] === 'PM') hour += 12
  const placed = new Date(placedAt)
  let year = Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric' }).format(placed))
  // A window in January for an order placed in December is next year's.
  if (month < Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, month: 'numeric' }).format(placed)) - 1) year += 1
  const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${m[4] ?? '00'}:00+05:30`
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

const ACTIVE = ['placed', 'confirmed', 'packed', 'out_for_delivery']

/** Collected at the store instead of delivered. */
export const isPickup = (o: Pick<OrderView, 'fulfilment'>) => o.fulfilment === 'pickup'

/** An order still on its way after its delivery window closed. One ready at the store isn't late: it waits for the patient. */
export function isDelayed(o: Pick<OrderView, 'status' | 'deliverySlot' | 'fulfilment'> & { placedAt: string | null; createdAt?: string }, now = new Date()) {
  if (!ACTIVE.includes(o.status) || (isPickup(o) && o.status === 'out_for_delivery')) return false
  const at = orderedAt(o)
  const end = at ? windowEnd(o.deliverySlot, at) : null
  return end !== null && now.getTime() > end.getTime()
}

export interface PlaceOrderInput {
  lines: { medicineCode: string; qty: number }[]
  addressId: number
  slot: DeliverySlot
  paymentMethod: 'online' | 'cod'
  prescriptionCodes?: string[]
  prescriptionFileIds?: number[]
}

/**
 * The order as placed; a held order (online) also carries `holdExpiresAt`. `placedAt` is null until
 * a held order is paid, so `createdAt` is when the patient ordered.
 */
export type PlacedOrder = Omit<OrderView, 'placedAt' | 'lines'> & {
  placedAt: string | null
  createdAt?: string
  lines: (OrderView['lines'][number] & { rxRequired?: boolean })[]
  holdExpiresAt?: string | null
  prescriptions?: ({ kind: 'kdc'; code: string } | { kind: 'upload'; fileId: number; name: string })[]
  /** The 4-digit code the patient gives the rider at the door: only while out for delivery, and not once locked. */
  deliveryOtp?: string | null
  /** Out for delivery, but the code was locked after too many wrong tries (KDC+ can send a new one). */
  deliveryCodeLocked?: boolean
  /** Each time the order went out (detail only), oldest first. */
  deliveryAttempts?: DeliveryAttempt[]
}

/** One trip out with the order; `reason` is the server's words for a failed one ("nobody was home"). */
export interface DeliveryAttempt {
  attempt: number
  outAt: string | null
  outcome: 'out' | 'delivered' | 'failed' | string
  reason: string | null
  endedAt: string | null
}

/** An order goes out at most this many times; after that it is returned to the pharmacy. */
export const MAX_DELIVERY_ATTEMPTS = 3

/** The server's statuses in the patient's words (the server's `stage` wins when it has one). */
export const ORDER_STATUS_LABEL: Record<string, string> = {
  pending_payment: 'Waiting for payment',
  placed: 'Order confirmed',
  confirmed: 'Prescription verified',
  packed: 'Packed at pharmacy',
  out_for_delivery: 'Out for delivery',
  delivery_failed: 'Delivery attempt failed',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  returned: 'Returned to pharmacy',
}
export const orderStatusLabel = (o: { status: string; stage?: string | null }) => o.stage || ORDER_STATUS_LABEL[o.status] || o.status

/** The latest failed attempt's reason, for an order that couldn't be delivered. */
export function lastFailure(o: Pick<PlacedOrder, 'deliveryAttempts'>): DeliveryAttempt | null {
  const failed = (o.deliveryAttempts ?? []).filter((a) => a.outcome === 'failed')
  return failed.length ? failed.reduce((a, b) => (b.attempt > a.attempt ? b : a)) : null
}

/** Why a returned order came back, without the server's "Returned to store: " prefix. */
export const returnReason = (reason: string | null | undefined) => (reason ?? '').replace(/^Returned to store:\s*/i, '').trim() || null

/** When the patient ordered: paid/COD orders' placedAt, else (held for payment) createdAt. */
export const orderedAt = (o: { placedAt: string | null; createdAt?: string }) => o.placedAt ?? o.createdAt ?? null

/** Sent with `idempotencyKey`, the same order sent twice (double click, retry, second tab) is placed once. */
export const placeOrder = (input: PlaceOrderInput, idempotencyKey?: string) =>
  api.post<PlacedOrder>('/patient/pharmacy/orders', input, idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined)
export const getPlacedOrder = (code: string) => api.get<PlacedOrder>(`/patient/pharmacy/orders/${enc(code)}`)

/** Before the pharmacy packs it (waiting for payment, placed, confirmed) the patient can cancel; afterwards the server answers 409. */
export const PATIENT_CANCELLABLE = ['pending_payment', 'placed', 'confirmed'] as const
export const canPatientCancel = (o: { status: string }) => (PATIENT_CANCELLABLE as readonly string[]).includes(o.status)
/** Why the patient is cancelling (the app's choices; "Other" lets them write it). */
export const CANCEL_REASONS = ['Ordered by mistake', 'Found it elsewhere', 'Delivery too late', 'Other'] as const

/**
 * POST /patient/pharmacy/orders/:code/cancel {reason?}: the server releases the stock, refunds anything
 * paid online in full (cancellation.refundAmount) and tells the pharmacy. 409 once packed.
 */
export function cancelPharmacyOrder(code: string, reason?: string) {
  const why = reason?.trim()
  return api.post<PlacedOrder>(`/patient/pharmacy/orders/${enc(code)}/cancel`, why && why.length >= 3 ? { reason: why.slice(0, 255) } : {})
}

/* ------------------------------------------------------------ serviceability */

/**
 * GET /public/pharmacy/serviceable?pincode= (no token). `restricted: false`: no pharmacy has set
 * a delivery area yet, so every pincode is served. Checkout refuses an unserved pincode with
 * 422 `pincode_not_serviceable` (`errors.addressId`).
 */
export interface Serviceability {
  pincode: string
  serviceable: boolean
  restricted: boolean
  message: string
}
export const PINCODE_RE = /^\d{6}$/
export const notServiceableText = (pincode: string) => `We don’t deliver medicines to ${pincode} yet. Choose another address, or check back soon.`
const SERVICE_TTL_MS = 5 * 60_000
const serviceCache = new Map<string, { at: number; value: Promise<Serviceability> }>()
/** Cached for a few minutes per pincode (the picker asks for every saved address); a failed lookup isn't kept. */
export function checkServiceable(pincode: string): Promise<Serviceability> {
  const pin = pincode.trim()
  const hit = serviceCache.get(pin)
  if (hit && Date.now() - hit.at < SERVICE_TTL_MS) return hit.value
  const value = api.get<Serviceability>('/public/pharmacy/serviceable', { pincode: pin })
  serviceCache.set(pin, { at: Date.now(), value })
  value.catch(() => serviceCache.delete(pin))
  return value
}
/** Forget a pincode's answer (checkout refused it, so the cached "yes" is stale). */
export const forgetServiceable = (pincode?: string) => (pincode ? serviceCache.delete(pincode.trim()) : serviceCache.clear())

/**
 * Checkout's 422 `pincode_not_serviceable`. The panel's ApiError may not carry `errorCode` yet,
 * so this also matches a 422 whose field error is on `addressId` with the "don’t deliver" text.
 */
export function isNotServiceable(e: unknown): boolean {
  if (!e || typeof e !== 'object') return false
  const err = e as { status?: number; errorCode?: string; fields?: Record<string, string[]>; message?: string }
  if (err.errorCode === 'pincode_not_serviceable') return true
  if (err.status !== 422) return false
  const text = [...(err.fields?.addressId ?? []), err.message ?? ''].join(' ')
  return /deliver medicines to|serviceable/i.test(text)
}

/** One page of the patient's medicine orders, newest first (the server allows up to 50 a page). */
export const ORDERS_PAGE = 20
export async function listOrderPage(page: number, limit = ORDERS_PAGE): Promise<Page<PlacedOrder>> {
  const r = await api.get<Page<PlacedOrder> | { rows: PlacedOrder[] }>('/patient/pharmacy/orders', { scope: 'all', page, limit })
  const list = Array.isArray(r) ? r : (r?.rows ?? [])
  const total = 'total' in r && typeof r.total === 'number' ? r.total : list.length
  return { rows: list, total, page, pageSize: limit }
}

/** Looks up medicines by code a few at a time (the catalogue has no lookup by a list of codes). */
export async function getMedicines(codes: string[], concurrency = 4): Promise<(MedicineDetail | null)[]> {
  const out: (MedicineDetail | null)[] = new Array(codes.length).fill(null)
  let next = 0
  const worker = async () => {
    while (next < codes.length) {
      const i = next++
      out[i] = await getMedicine(codes[i]).catch(() => null)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, codes.length) }, worker))
  return out
}

/** The pharmacy's invoice for a delivered order (issued at delivery). */
export async function orderInvoice(code: string): Promise<{ number: string } | null> {
  const r = await api.get<{ number: string; ref: string }[] | { rows: { number: string; ref: string }[] }>('/patient/invoices', { ref: code })
  const rows = Array.isArray(r) ? r : (r?.rows ?? [])
  return rows.find((i) => i.ref === code) ?? rows[0] ?? null
}

export const priceOf = (m: Pick<MedicineView, 'price'>) => num(m.price)
export const mrpOf = (m: Pick<MedicineView, 'mrp'>) => num(m.mrp)

/* ------------------------------------------------------------ returns (Wave 5) */

/**
 * Post-delivery returns: POST/GET /patient/pharmacy/orders/:code/returns, GET /patient/pharmacy/returns[/:code],
 * POST …/returns/:code/cancel (docs/pharmacy-wave5-api.md §1). Money in these views is integer paise.
 */
export const RETURN_REASONS = [
  { id: 'damaged', label: 'Damaged', hint: 'Broken seal, crushed strip, leaking bottle', photo: true },
  { id: 'expired', label: 'Expired or near expiry', hint: 'Past or close to the date on the pack', photo: false },
  { id: 'wrong_item', label: 'Wrong item', hint: 'Not the medicine, strength or pack you ordered', photo: true },
  { id: 'not_as_described', label: 'Not as described', hint: 'Different from what the listing said', photo: false },
  { id: 'other', label: 'Something else', hint: 'Tell us what went wrong', photo: false },
] as const
export type ReturnReason = (typeof RETURN_REASONS)[number]['id']
/** The server's limits: photos per return, and the note's length (required for "other"). */
export const MAX_RETURN_PHOTOS = 5
export const RETURN_NOTE_MIN = 3
export const RETURN_NOTE_MAX = 500
export type ReturnStatus = 'requested' | 'approved' | 'rejected' | 'received' | 'refunded' | 'cancelled'

export interface ReturnLine {
  id: number
  orderItemId: number
  name: string
  batchNo: string | null
  qty: number
  receivedQty: number | null
  disposition: string | null
}

export interface ReturnView {
  code: string
  orderCode: string
  pharmacy: { code: string; name: string }
  source: 'patient' | 'admin'
  reason: ReturnReason
  reasonLabel: string
  note: string | null
  status: ReturnStatus
  paymentMethod: 'cod' | 'online'
  lines: ReturnLine[]
  photoFileIds: number[]
  decision: { at: string; note: string | null } | null
  receivedAt: string | null
  creditNote: { number: string; totalPaise: number; issuedAt: string } | null
  refund: { amountPaise: number; method: 'online' | 'cash'; at: string } | null
  createdAt: string
}

export interface ReturnRequestInput {
  reason: ReturnReason
  note?: string
  lines: { medicineCode: string; qty: number }[]
  photoFileIds?: number[]
}

export const paiseToRupees = (p: number | null | undefined) => (Number(p ?? 0) || 0) / 100

export const RETURN_STATUS_LABEL: Record<ReturnStatus, string> = {
  requested: 'Requested',
  approved: 'Approved',
  rejected: 'Not accepted',
  received: 'Received by the pharmacy',
  refunded: 'Refunded',
  cancelled: 'Withdrawn',
}
/** Why the pharmacy closed the return as not received, or null: the server cancels it with "… Not received: <why>"; a patient's own withdrawal has no note. */
export const notReceivedWhy = (r: Pick<ReturnView, 'status' | 'decision'>) => (r.status === 'cancelled' ? (/Not received:\s*(.*)$/s.exec(r.decision?.note ?? '')?.[1]?.trim() ?? null) : null)
/** Still holding packs: what's left to return excludes these (a received return holds what was accepted). */
export const isLiveReturn = (r: Pick<ReturnView, 'status'>) => r.status !== 'rejected' && r.status !== 'cancelled'

/** Sent with the same `idempotencyKey`, a retried request (double click, flaky network) opens one return. */
export const requestReturn = (orderCode: string, input: ReturnRequestInput, idempotencyKey: string) =>
  api.post<ReturnView>(`/patient/pharmacy/orders/${enc(orderCode)}/returns`, input, { 'Idempotency-Key': idempotencyKey })
const listOf = <T>(r: T[] | { rows: T[] }) => (Array.isArray(r) ? r : (r?.rows ?? []))
export const listOrderReturns = async (orderCode: string) => listOf(await api.get<ReturnView[] | { rows: ReturnView[] }>(`/patient/pharmacy/orders/${enc(orderCode)}/returns`))
export const listMyReturns = async () => listOf(await api.get<ReturnView[] | { rows: ReturnView[] }>('/patient/pharmacy/returns'))
export const getReturn = (code: string) => api.get<ReturnView>(`/patient/pharmacy/returns/${enc(code)}`)
export const cancelReturn = (code: string) => api.post<ReturnView>(`/patient/pharmacy/returns/${enc(code)}/cancel`)
/** A photo of the problem (images only); attached when the return is requested, else deleted by the server after a day. */
export const uploadReturnPhoto = (file: File) => api.upload(file, 'return_evidence')

/** The last day a return can be asked for (`days`: PharmacyRules.returnWindowDays), or null when the order wasn't delivered. */
export function returnDeadline(o: { status: string; deliveredAt: string | null }, days = DEFAULT_RULES.returnWindowDays): Date | null {
  if (o.status !== 'delivered' || !o.deliveredAt) return null
  const d = new Date(new Date(o.deliveredAt).getTime() + days * 86_400_000)
  return Number.isNaN(d.getTime()) ? null : d
}
export const canRequestReturn = (o: { status: string; deliveredAt: string | null }, days?: number, now = new Date()) => {
  const end = returnDeadline(o, days)
  return end !== null && now.getTime() <= end.getTime()
}

/**
 * Packs still returnable per order line (by name: the patient's order lines don't carry their id, and a return line
 * names the order line it came from): delivered less live returns; a received return holds what was accepted.
 */
export function returnableQty(lines: { name: string; qty: number }[], returns: Pick<ReturnView, 'status' | 'lines'>[]) {
  const held = new Map<string, number>()
  for (const r of returns.filter(isLiveReturn))
    for (const l of r.lines) {
      const q = r.status === 'received' || r.status === 'refunded' ? (l.receivedQty ?? l.qty) : l.qty
      held.set(l.name, (held.get(l.name) ?? 0) + q)
    }
  return lines.map((l) => Math.max(0, l.qty - (held.get(l.name) ?? 0)))
}

/* ------------------------------------------------------------ proposed changes (Wave 5) */

/**
 * The pharmacy's proposed substitution / partial fulfilment, waiting for the patient's consent:
 * GET /patient/pharmacy/orders/:code/changes, POST …/changes/:id/accept|reject (§2). The order view doesn't
 * embed the open proposal, so the order page asks for it.
 */
export type ChangeStatus = 'proposed' | 'accepted' | 'rejected' | 'expired' | 'withdrawn'
export interface ChangeLine {
  orderItemId: number
  action: 'substitute' | 'reduce' | 'remove'
  from: { name: string; qty: number; unitPaise: number; amountPaise: number }
  to: { medicineCode: string | null; name: string; qty: number; unitPaise: number; amountPaise: number } | null
  differencePaise: number
}
export interface OrderChange {
  code: string
  orderCode: string | null
  status: ChangeStatus
  note: string | null
  lines: ChangeLine[]
  oldTotalPaise: number
  newTotalPaise: number
  differencePaise: number
  refundPaise: number
  expiresAt: string
  decidedAt: string | null
  decisionNote: string | null
  createdAt: string
}
/** Only before packing: the statuses a proposal can arrive on. */
export const CHANGEABLE_STATUSES = ['placed', 'confirmed']
export const listOrderChanges = async (orderCode: string) => listOf(await api.get<OrderChange[] | { rows: OrderChange[] }>(`/patient/pharmacy/orders/${enc(orderCode)}/changes`))
export const acceptChange = (orderCode: string, changeCode: string) => api.post<OrderChange>(`/patient/pharmacy/orders/${enc(orderCode)}/changes/${enc(changeCode)}/accept`)
export const rejectChange = (orderCode: string, changeCode: string, body: { note?: string; cancelOrder?: boolean } = {}) =>
  api.post<OrderChange>(`/patient/pharmacy/orders/${enc(orderCode)}/changes/${enc(changeCode)}/reject`, body)
/** The open proposal (newest first from the server; at most one is open). */
export const openChange = (changes: OrderChange[]) => changes.find((c) => c.status === 'proposed') ?? null
/** "1 h 05 min", "4 min 10 s", or null once it has expired. */
export function timeLeft(expiresAt: string, now = Date.now()): string | null {
  const ms = new Date(expiresAt).getTime() - now
  if (!(ms > 0)) return null
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h) return `${h} h ${String(m).padStart(2, '0')} min`
  return m ? `${m} min ${String(s % 60).padStart(2, '0')} s` : `${s % 60} s`
}
