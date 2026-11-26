/**
 * The KDC+ Store: KDC+'s own (house) pharmacy, run from the admin panel. Its stock,
 * receipts and orders use the pharmacy-portal calls bound to `/admin/store`
 * (`inventoryApi` / `storeOrdersApi`); this file adds what only the house store has:
 * the store's own setup, suppliers, purchase orders and reorder suggestions.
 *
 * Permissions (the server enforces them): view → pharmacy.view; drafts, receiving and
 * suppliers → pharmacy.edit; ordering, cancelling and closing POs, stock adjustments
 * and purchase costs → pharmacy.approve. Amounts are always computed by the server.
 */
import { ApiError } from '@/lib/api/errors'
import { api } from '@/lib/api/http'
import { pagedList } from '@/lib/api/list'
import type { ListParams, Paged } from '@/types'
import { dayOf, toReceipt, type Receipt, type StoreApiBase } from './inventory'
import { rowsOf } from './staff'

type Raw = Record<string, unknown>
const BASE = '/admin/store'
const enc = encodeURIComponent

const num = (v: unknown, fallback = 0) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}
const numOrNull = (v: unknown) => (v === null || v === undefined || v === '' ? null : num(v))
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const strOrNull = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v))
const nameOf = (v: unknown) => (v && typeof v === 'object' ? strOrNull((v as Raw).name) : strOrNull(v))
const money = (n: number) => Math.round(n * 100) / 100

const pageOf = <B>(p: Paged<Raw> | Raw[] | { rows: Raw[] }, fn: (r: Raw) => B): Paged<B> => {
  const rows = rowsOf(p as Raw[] | { rows: Raw[] })
  const pg = p as Partial<Paged<Raw>>
  return { rows: rows.map(fn), total: num(pg.total, rows.length), page: num(pg.page, 1), pageSize: num(pg.pageSize, rows.length || 25) }
}

/* ---------------------------------------------------------------- the store itself */

export interface StoreInfo {
  code: string
  name: string
  kind: string
  status: string
  legalName: string
  city: string
  locality: string
  addressLine: string
  pincode: string
  state: string
  gstin: string
  licenceNo: string
  dlValidUntil: string | null
  phone: string
  pharmacistName: string
  pharmacistRegNo: string
  invoicePrefix: string
  coverageKm: number | null
  nearExpiryDays: number | null
  minShelfLifeDays: number | null
  defaultReorderLevel: number | null
}

const toStore = (p: Raw): StoreInfo => ({
  code: str(p.code ?? p.id),
  name: str(p.name),
  kind: str(p.kind) || 'house',
  status: str(p.status) || 'active',
  legalName: str(p.legalName),
  city: str(p.city),
  locality: str(p.locality),
  addressLine: str(p.addressLine),
  pincode: str(p.pincode),
  state: str(p.state),
  gstin: str(p.gstin),
  licenceNo: str(p.licenceNo ?? p.licence),
  dlValidUntil: dayOf(p.dlValidUntil),
  phone: str(p.phone),
  pharmacistName: str(p.pharmacistName),
  pharmacistRegNo: str(p.pharmacistRegNo),
  invoicePrefix: str(p.invoicePrefix),
  coverageKm: numOrNull(p.coverageKm),
  nearExpiryDays: numOrNull(p.nearExpiryDays),
  minShelfLifeDays: numOrNull(p.minShelfLifeDays),
  defaultReorderLevel: numOrNull(p.defaultReorderLevel),
})

/** GET /admin/store: the house pharmacy, or null when it isn't set up yet (404). */
export async function getStore(): Promise<StoreInfo | null> {
  try {
    return toStore(await api.get<Raw>(BASE))
  } catch (e) {
    // A server without the KDC+ Store answers "Route not found": that isn't "not set up".
    if (e instanceof ApiError && e.status === 404 && /route not found/i.test(e.message)) throw new ApiError('This KDC+ server doesn’t have the KDC+ Store yet.', 404)
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}

export type StoreInput = Omit<StoreInfo, 'code' | 'kind' | 'status' | 'coverageKm' | 'nearExpiryDays' | 'minShelfLifeDays' | 'defaultReorderLevel'> & {
  coverageKm?: number | string | null
  nearExpiryDays?: number | string | null
  minShelfLifeDays?: number | string | null
  defaultReorderLevel?: number | string | null
}

/** Text as trimmed text (blank → null on edit, left out on create); numbers as numbers. */
function storeBody(input: Partial<StoreInput>, edit: boolean) {
  const out: Record<string, unknown> = {}
  const text = ['name', 'legalName', 'city', 'locality', 'addressLine', 'pincode', 'state', 'licenceNo', 'phone', 'pharmacistName', 'pharmacistRegNo'] as const
  for (const k of text) {
    const v = input[k]
    if (v === undefined) continue
    const t = String(v ?? '').trim()
    if (t) out[k] = t
    else if (edit && !['name', 'city', 'locality', 'licenceNo', 'phone'].includes(k)) out[k] = null
  }
  if (input.gstin !== undefined) out.gstin = String(input.gstin).toUpperCase().replace(/\s+/g, '')
  if (input.invoicePrefix !== undefined && String(input.invoicePrefix).trim()) out.invoicePrefix = String(input.invoicePrefix).trim().toUpperCase()
  if (input.phone) out.phone = String(input.phone).replace(/\D/g, '').slice(-10)
  if (input.dlValidUntil !== undefined) {
    if (input.dlValidUntil) out.dlValidUntil = input.dlValidUntil
    else if (edit) out.dlValidUntil = null
  }
  for (const k of ['coverageKm', 'nearExpiryDays', 'minShelfLifeDays', 'defaultReorderLevel'] as const) {
    const v = input[k]
    if (v !== undefined && v !== null && String(v) !== '') out[k] = Number(v)
  }
  return out
}

/** POST /admin/store (pharmacy.edit, once): sets up the house store with its seller details. */
export async function createStore(input: StoreInput): Promise<StoreInfo> {
  return toStore(await api.post<Raw>(BASE, storeBody(input, false)))
}

/** PATCH /admin/store */
export async function updateStore(input: Partial<StoreInput>): Promise<StoreInfo> {
  return toStore(await api.patch<Raw>(BASE, storeBody(input, true)))
}

/* ---------------------------------------------------------------- suppliers */

export type SupplierStatus = 'active' | 'inactive'

export interface Supplier {
  code: string
  name: string
  contactPerson: string | null
  phone: string
  email: string | null
  gstin: string | null
  dlNumber: string | null
  addressLine: string | null
  city: string | null
  state: string | null
  pincode: string | null
  paymentTermsDays: number
  status: SupplierStatus
  notes: string | null
  createdAt: string | null
  /** Purchasing record (list only): open orders and their value (pharmacy.edit), 90-day spend (pharmacy.approve), on-time %, average lead time. */
  openPurchaseOrders: number | null
  openValue: number | null
  purchaseOrderCount: number | null
  recentSpend: number | null
  onTimePct: number | null
  avgLeadDays: number | null
  lastOrderDate: string | null
}

export interface SupplierDetail extends Supplier {
  purchaseOrders: PurchaseOrderSummary[]
  receipts: { code: string; status: string; supplierInvoiceNo: string | null; postedAt: string | null; createdAt: string | null; total: number | null }[]
}

const toSupplier = (s: Raw): Supplier => ({
  code: str(s.code ?? s.id),
  name: str(s.name),
  contactPerson: strOrNull(s.contactPerson),
  phone: str(s.phone),
  email: strOrNull(s.email),
  gstin: strOrNull(s.gstin),
  dlNumber: strOrNull(s.dlNumber),
  addressLine: strOrNull(s.addressLine),
  city: strOrNull(s.city),
  state: strOrNull(s.state),
  pincode: strOrNull(s.pincode),
  paymentTermsDays: num(s.paymentTermsDays),
  status: (str(s.status) || 'active') as SupplierStatus,
  notes: strOrNull(s.notes),
  createdAt: strOrNull(s.createdAt),
  openPurchaseOrders: numOrNull(s.openPurchaseOrders),
  openValue: numOrNull(s.openValue),
  purchaseOrderCount: numOrNull(s.purchaseOrders),
  recentSpend: numOrNull(s.recentSpend),
  onTimePct: numOrNull(s.onTimePct),
  avgLeadDays: numOrNull(s.avgLeadDays),
  lastOrderDate: dayOf(s.lastOrderDate),
})

const SUPPLIER_SORT = ['name', 'openPurchaseOrders', 'recentSpend', 'onTimePct', 'avgLeadDays', 'lastOrderDate']

/** GET /admin/store/suppliers?q=&status=&sort=&page=&limit= */
function listSuppliersAt(b: StoreApiBase, params: ListParams): Promise<Paged<Supplier>> {
  return pagedList(params, async (p) =>
    pageOf(
      await api.get<Paged<Raw>>(`${b}/suppliers`, { q: p.q?.trim().slice(0, 100) || undefined, status: p.filters?.status || undefined, sort: p.sort && SUPPLIER_SORT.includes(p.sort.key) ? `${p.sort.key}:${p.sort.dir}` : undefined, page: p.page, limit: Math.min(p.pageSize, 100) }),
      toSupplier,
    ),
  )
}

/** Active suppliers matching `q`, for pickers. */
async function searchSuppliersAt(b: StoreApiBase, q: string): Promise<Supplier[]> {
  return (await listSuppliersAt(b, { q, page: 1, pageSize: 20, filters: { status: 'active' } })).rows
}

/** GET /admin/store/suppliers/:code, with its recent purchase orders and receipts. */
async function getSupplierAt(b: StoreApiBase, code: string): Promise<SupplierDetail> {
  const r = await api.get<Raw>(`${b}/suppliers/${enc(code)}`)
  const pos = (Array.isArray(r.purchaseOrders) ? r.purchaseOrders : Array.isArray(r.recentPurchaseOrders) ? r.recentPurchaseOrders : []) as Raw[]
  const recs = (Array.isArray(r.receipts) ? r.receipts : Array.isArray(r.recentReceipts) ? r.recentReceipts : []) as Raw[]
  return {
    ...toSupplier(r),
    purchaseOrders: pos.map(toPoSummary),
    receipts: recs.map((x) => ({ code: str(x.code), status: str(x.status), supplierInvoiceNo: strOrNull(x.supplierInvoiceNo), postedAt: strOrNull(x.postedAt), createdAt: strOrNull(x.createdAt), total: numOrNull((x.totals as Raw | undefined)?.total ?? x.total) })),
  }
}

export interface SupplierInput {
  name: string
  contactPerson?: string
  phone: string
  email?: string
  gstin?: string
  dlNumber?: string
  addressLine?: string
  city?: string
  state?: string
  pincode?: string
  paymentTermsDays?: number | string
  notes?: string
  status?: SupplierStatus
}

function supplierBody(input: Partial<SupplierInput>, edit: boolean) {
  const out: Record<string, unknown> = {}
  for (const k of ['name', 'contactPerson', 'email', 'dlNumber', 'addressLine', 'city', 'state', 'pincode', 'notes'] as const) {
    const v = input[k]
    if (v === undefined) continue
    const t = String(v).trim()
    if (t) out[k] = t
    else if (edit && k !== 'name') out[k] = null
  }
  if (input.phone !== undefined) out.phone = String(input.phone).trim()
  if (input.gstin !== undefined) {
    const g = String(input.gstin).toUpperCase().replace(/\s+/g, '')
    if (g) out.gstin = g
    else if (edit) out.gstin = null
  }
  if (input.paymentTermsDays !== undefined && String(input.paymentTermsDays) !== '') out.paymentTermsDays = Number(input.paymentTermsDays)
  if (input.status) out.status = input.status
  return out
}

/** POST /admin/store/suppliers (pharmacy.edit) */
async function createSupplierAt(b: StoreApiBase, input: SupplierInput): Promise<Supplier> {
  return toSupplier(await api.post<Raw>(`${b}/suppliers`, supplierBody(input, false)))
}

/** PATCH /admin/store/suppliers/:code (pharmacy.edit), including activate / deactivate. */
async function updateSupplierAt(b: StoreApiBase, code: string, input: Partial<SupplierInput>): Promise<Supplier> {
  return toSupplier(await api.patch<Raw>(`${b}/suppliers/${enc(code)}`, supplierBody(input, true)))
}

/* ---------------------------------------------------------------- purchase orders */

export const PO_STATUSES = ['draft', 'ordered', 'partially_received', 'received', 'closed', 'cancelled'] as const
export type PoStatus = (typeof PO_STATUSES)[number]
export const PO_STATUS_LABEL: Record<PoStatus, string> = { draft: 'Draft', ordered: 'Ordered', partially_received: 'Partly received', received: 'Received', closed: 'Closed short', cancelled: 'Cancelled' }
export const PO_TONE = { draft: 'neutral', ordered: 'info', partially_received: 'pending', received: 'success', closed: 'neutral', cancelled: 'neutral' } as const

export interface PoTotals {
  taxable: number
  gst: number
  total: number
}

export interface PurchaseOrderSummary {
  code: string
  status: PoStatus
  supplier: { code: string; name: string; gstin?: string | null } | null
  orderDate: string | null
  expectedDate: string | null
  /** Ordered or partly received with the expected date passed. */
  overdue: boolean
  daysOverdue: number | null
  /** At the ordered rates. Null for view-only admins (pharmacy.edit sees PO money). */
  totals: PoTotals | null
  /** What the posted receipts against the PO were worth (their rates). Null as `totals`. */
  receivedValue: PoTotals | null
  lineCount: number
  /** Received / ordered packs over all lines, when the list sends them. */
  qtyOrdered: number | null
  qtyReceived: number | null
  createdAt: string | null
}

export interface PoLine {
  id: string
  lineNo: number
  medicineCode: string
  name: string
  pack: string
  qtyOrdered: number
  qtyReceived: number
  outstanding: number
  freeQtyExpected: number
  /** Free packs received so far (never above what was expected). */
  freeQtyReceived: number
  /** Null (with discountPct and amount) for view-only admins. */
  purchaseRate: number | null
  discountPct: number | null
  gstRate: number
  mrpExpected: number | null
  /** After discount, before GST. */
  amount: number | null
}

export interface PoEvent {
  from: string | null
  to: string
  at: string
  actorName: string | null
  note: string | null
}

export interface PurchaseOrder extends Omit<PurchaseOrderSummary, 'supplier'> {
  supplier: { code: string; name: string; gstin: string | null; phone: string | null; email: string | null } | null
  notes: string | null
  lines: PoLine[]
  receipts: { code: string; status: string; postedAt: string | null; supplierInvoiceNo: string | null; createdAt: string | null }[]
  events: PoEvent[]
  createdBy: string | null
  orderedBy: string | null
  orderedAt: string | null
  emailed: boolean | null
  cancelReason: string | null
  closeReason: string | null
}

const totalsOf = (t: unknown): PoTotals | null => (t && typeof t === 'object' ? { taxable: num((t as Raw).taxable), gst: num((t as Raw).gst), total: num((t as Raw).total) } : null)

const supplierRef = (s: unknown, r: Raw) => {
  if (s && typeof s === 'object') {
    const o = s as Raw
    return { code: str(o.code), name: str(o.name), gstin: strOrNull(o.gstin), phone: strOrNull(o.phone), email: strOrNull(o.email) }
  }
  return r.supplierCode || r.supplierName ? { code: str(r.supplierCode), name: str(r.supplierName ?? r.supplierCode), gstin: null, phone: null, email: null } : null
}

function toPoSummary(r: Raw): PurchaseOrderSummary {
  const lines = Array.isArray(r.lines) ? (r.lines as Raw[]) : null
  const s = supplierRef(r.supplier, r)
  return {
    code: str(r.code ?? r.id),
    status: (str(r.status) || 'draft') as PoStatus,
    supplier: s ? { code: s.code, name: s.name, gstin: s.gstin } : null,
    orderDate: dayOf(r.orderDate),
    expectedDate: dayOf(r.expectedDate),
    overdue: Boolean(r.overdue),
    daysOverdue: numOrNull(r.daysOverdue),
    totals: totalsOf(r.totals),
    receivedValue: totalsOf(r.receivedValue),
    lineCount: num(r.lineCount, lines?.length ?? 0),
    qtyOrdered: numOrNull(r.qtyOrdered) ?? (lines ? lines.reduce((t, l) => t + num(l.qtyOrdered), 0) : null),
    qtyReceived: numOrNull(r.qtyReceived) ?? (lines ? lines.reduce((t, l) => t + num(l.qtyReceived), 0) : null),
    createdAt: strOrNull(r.createdAt),
  }
}

const toPoLine = (l: Raw, i: number): PoLine => {
  const ordered = num(l.qtyOrdered)
  const received = num(l.qtyReceived)
  return {
    id: str(l.id),
    lineNo: num(l.lineNo, i + 1),
    medicineCode: str(l.medicineCode),
    name: str(l.name ?? l.medicineName),
    pack: str(l.pack),
    qtyOrdered: ordered,
    qtyReceived: received,
    outstanding: num(l.outstanding, Math.max(0, ordered - received)),
    freeQtyExpected: num(l.freeQtyExpected),
    freeQtyReceived: num(l.freeQtyReceived),
    purchaseRate: numOrNull(l.purchaseRate),
    discountPct: numOrNull(l.discountPct),
    gstRate: num(l.gstRate),
    mrpExpected: numOrNull(l.mrpExpected),
    amount: numOrNull(l.amount),
  }
}

const toPo = (r: Raw): PurchaseOrder => {
  const lines = (Array.isArray(r.lines) ? (r.lines as Raw[]) : []).map(toPoLine)
  return {
    ...toPoSummary(r),
    supplier: supplierRef(r.supplier, r),
    notes: strOrNull(r.notes),
    lines,
    qtyOrdered: lines.reduce((t, l) => t + l.qtyOrdered, 0),
    qtyReceived: lines.reduce((t, l) => t + Math.min(l.qtyReceived, l.qtyOrdered), 0),
    receipts: (Array.isArray(r.receipts) ? (r.receipts as Raw[]) : []).map((x) => ({ code: str(x.code), status: str(x.status), postedAt: strOrNull(x.postedAt), supplierInvoiceNo: strOrNull(x.supplierInvoiceNo), createdAt: strOrNull(x.createdAt) })),
    createdBy: nameOf(r.createdBy),
    orderedBy: nameOf(r.orderedBy),
    orderedAt: strOrNull(r.orderedAt),
    events: (Array.isArray(r.events) ? (r.events as Raw[]) : []).map((e) => ({ from: strOrNull(e.from), to: str(e.to), at: str(e.at ?? e.createdAt), actorName: strOrNull(e.actorName) ?? nameOf(e.actor), note: strOrNull(e.note) })),
    emailed: typeof r.emailed === 'boolean' ? r.emailed : null,
    cancelReason: strOrNull(r.cancelReason),
    closeReason: strOrNull(r.closeReason),
  }
}

/** Per tab (after supplier, search and dates), money totals of the filtered orders (pharmacy.edit) and store-wide KPIs. */
export interface PoListSummary {
  counts: Record<PoStatus | 'all' | 'overdue', number>
  totals: { orders: number; ordered: number; received: number } | null
  kpis: { awaitingReceipt: number; openValue: number | null; overdue: number; overdueValue: number | null; drafts: number; receivedThisMonth: { receipts: number; value: number | null } }
}
export type PoPage = Paged<PurchaseOrderSummary> & { summary: PoListSummary | null }

const PO_SORT = ['createdAt', 'orderDate', 'expectedDate', 'total']

/** The PO list query (also the filters of the Partner portal's PO CSV report). */
export const poQuery = (p: ListParams) => {
  const f = p.filters ?? {}
  return { status: f.status && f.status !== 'overdue' ? f.status : undefined, overdue: f.status === 'overdue' || f.overdue === 'true' ? 'true' : undefined, supplier: f.supplier || undefined, from: f.from || undefined, to: f.to || undefined, q: p.q?.trim().slice(0, 100) || undefined, sort: p.sort && PO_SORT.includes(p.sort.key) ? `${p.sort.key}:${p.sort.dir}` : undefined, page: p.page, limit: Math.min(p.pageSize, 100) }
}

const poSummaryOf = (r: Raw): PoListSummary | null => {
  const c = r.counts as Raw | undefined
  const k = r.kpis as Raw | undefined
  if (!c || !k) return null
  const t = r.totals as Raw | null | undefined
  const m = (k.receivedThisMonth ?? {}) as Raw
  return {
    counts: Object.fromEntries(['all', ...PO_STATUSES, 'overdue'].map((x) => [x, num(c[x])])) as PoListSummary['counts'],
    totals: t ? { orders: num(t.orders), ordered: num(t.ordered), received: num(t.received) } : null,
    kpis: { awaitingReceipt: num(k.awaitingReceipt), openValue: numOrNull(k.openValue), overdue: num(k.overdue), overdueValue: numOrNull(k.overdueValue), drafts: num(k.drafts), receivedThisMonth: { receipts: num(m.receipts), value: numOrNull(m.value) } },
  }
}

/** Filters: status (or `overdue`), supplier (code), from, to (YYYY-MM-DD, on the PO's created date); sort createdAt|orderDate|expectedDate|total. */
async function listPurchaseOrdersAt(b: StoreApiBase, params: ListParams): Promise<PoPage> {
  if (params.pageSize > 100) return { ...(await pagedList(params, async (p) => pageOf(await api.get<Paged<Raw>>(`${b}/purchase-orders`, poQuery(p)), toPoSummary))), summary: null }
  const r = await api.get<Paged<Raw> & Raw>(`${b}/purchase-orders`, poQuery(params))
  return { ...pageOf(r, toPoSummary), summary: poSummaryOf(r) }
}

async function getPurchaseOrderAt(b: StoreApiBase, code: string): Promise<PurchaseOrder> {
  return toPo(await api.get<Raw>(`${b}/purchase-orders/${enc(code)}`))
}

export interface PoLineInput {
  medicineCode: string
  qtyOrdered: number
  freeQtyExpected?: number
  purchaseRate: number
  discountPct?: number
  gstRate: number
  mrpExpected?: number | null
}

export interface PoInput {
  supplierCode: string
  expectedDate?: string | null
  notes?: string | null
  lines: PoLineInput[]
}

/** Only what the person entered: amounts and totals are computed by the server. */
function poBody(input: PoInput, edit: boolean) {
  return {
    supplierCode: input.supplierCode,
    ...(input.expectedDate ? { expectedDate: input.expectedDate } : edit ? { expectedDate: null } : {}),
    ...(input.notes?.trim() ? { notes: input.notes.trim().slice(0, 500) } : edit ? { notes: null } : {}),
    lines: input.lines.map((l) => ({
      medicineCode: l.medicineCode,
      qtyOrdered: l.qtyOrdered,
      ...(l.freeQtyExpected ? { freeQtyExpected: l.freeQtyExpected } : {}),
      purchaseRate: money(l.purchaseRate),
      ...(l.discountPct ? { discountPct: money(l.discountPct) } : {}),
      gstRate: l.gstRate,
      ...(l.mrpExpected ? { mrpExpected: money(l.mrpExpected) } : {}),
    })),
  }
}

/** POST /admin/store/purchase-orders: a new draft. */
async function createPurchaseOrderAt(b: StoreApiBase, input: PoInput): Promise<PurchaseOrder> {
  return toPo(await api.post<Raw>(`${b}/purchase-orders`, poBody(input, false)))
}

/** PATCH /admin/store/purchase-orders/:code (drafts only). */
async function updatePurchaseOrderAt(b: StoreApiBase, code: string, input: PoInput): Promise<PurchaseOrder> {
  return toPo(await api.patch<Raw>(`${b}/purchase-orders/${enc(code)}`, poBody(input, true)))
}

/** POST …/order {email?} (pharmacy.approve): draft → ordered; totals freeze. `emailed` (this response only) says whether the supplier was emailed the PDF. */
async function orderPurchaseOrderAt(b: StoreApiBase, code: string, email = true): Promise<PurchaseOrder> {
  return toPo(await api.post<Raw>(`${b}/purchase-orders/${enc(code)}/order`, { email }))
}

/** POST …/receive: a receipt draft prefilled with the outstanding lines, linked to the PO. */
async function receivePurchaseOrderAt(b: StoreApiBase, code: string): Promise<Receipt> {
  return toReceipt(await api.post<Raw>(`${b}/purchase-orders/${enc(code)}/receive`))
}

async function cancelPurchaseOrderAt(b: StoreApiBase, code: string, reason: string): Promise<PurchaseOrder> {
  return toPo(await api.post<Raw>(`${b}/purchase-orders/${enc(code)}/cancel`, { reason: reason.trim().slice(0, 255) }))
}

/** Short-closes a partly received PO: what is outstanding is no longer expected. */
async function closePurchaseOrderAt(b: StoreApiBase, code: string, reason: string): Promise<PurchaseOrder> {
  return toPo(await api.post<Raw>(`${b}/purchase-orders/${enc(code)}/close`, { reason: reason.trim().slice(0, 255) }))
}

/** A new draft with the same supplier and lines. */
async function duplicatePurchaseOrderAt(b: StoreApiBase, code: string): Promise<PurchaseOrder> {
  return toPo(await api.post<Raw>(`${b}/purchase-orders/${enc(code)}/duplicate`))
}

/** GET …/pdf */
function purchaseOrderPdfAt(b: StoreApiBase, code: string) {
  return api.file(`${b}/purchase-orders/${enc(code)}/pdf`)
}

/* ---------------------------------------------------------------- reorder */

export interface ReorderSuggestion {
  medicineCode: string
  name: string
  pack: string
  available: number
  reorderLevel: number
  onOrder: number
  suggestedQty: number
  lastSupplier: { code: string; name: string; status: SupplierStatus } | null
  /** Null for view-only admins. */
  lastPurchaseRate: number | null
}

/** GET /admin/store/reorder-suggestions */
async function getReorderSuggestionsAt(b: StoreApiBase): Promise<ReorderSuggestion[]> {
  const r = await api.get<Raw[] | { rows: Raw[] }>(`${b}/reorder-suggestions`)
  return rowsOf(r).map((x) => {
    const s = x.lastSupplier as Raw | null | undefined
    return {
      medicineCode: str(x.medicineCode),
      name: str(x.name ?? x.medicineName),
      pack: str(x.pack),
      available: num(x.available),
      reorderLevel: num(x.reorderLevel),
      onOrder: num(x.onOrder),
      suggestedQty: num(x.suggestedQty),
      lastSupplier: s && s.code ? { code: str(s.code), name: str(s.name ?? s.code), status: (str(s.status) || 'active') as SupplierStatus } : null,
      lastPurchaseRate: numOrNull(x.lastPurchaseRate),
    }
  })
}

/** POST /admin/store/reorder-suggestions/po: a draft PO for one supplier at its last rates. */
async function createPoFromSuggestionsAt(b: StoreApiBase, supplierCode: string, lines: { medicineCode: string; qtyOrdered: number }[]): Promise<PurchaseOrder> {
  return toPo(await api.post<Raw>(`${b}/reorder-suggestions/po`, { supplierCode, lines }))
}

/* ---------------------------------------------------------------- bulk: purchase orders from inventory lines */

export interface FromItemsResult {
  created: { code: string; supplier: { code: string; name: string }; lines: number; total: number | null }[]
  skipped: { medicineCode: string; name: string; reason: string }[]
}

/** POST /admin/store/purchase-orders/from-items: one draft per last supplier, reorder quantities less what is on order. */
async function createPosFromItemsAt(b: StoreApiBase, medicineCodes: string[]): Promise<FromItemsResult> {
  const r = await api.post<Raw>(`${b}/purchase-orders/from-items`, { medicineCodes })
  return {
    created: (Array.isArray(r.created) ? (r.created as Raw[]) : []).map((c) => ({ code: str(c.code), supplier: { code: str((c.supplier as Raw)?.code), name: str((c.supplier as Raw)?.name) }, lines: num(c.lines), total: numOrNull(c.total) })),
    skipped: (Array.isArray(r.skipped) ? (r.skipped as Raw[]) : []).map((x) => ({ medicineCode: str(x.medicineCode), name: str(x.name), reason: str(x.reason) })),
  }
}

/* ---------------------------------------------------------------- purchasing, bound to a store */

/**
 * Suppliers, purchase orders and reorder suggestions for one store: the KDC+ Store
 * (`/admin/store`) or a partner's own store (`/pharmacy-portal`, Wave 4). Same shapes;
 * the server scopes every call to the caller's store.
 */
export function purchasingApi(b: StoreApiBase) {
  return {
    listSuppliers: (params: ListParams) => listSuppliersAt(b, params),
    searchSuppliers: (q: string) => searchSuppliersAt(b, q),
    getSupplier: (code: string) => getSupplierAt(b, code),
    createSupplier: (input: SupplierInput) => createSupplierAt(b, input),
    updateSupplier: (code: string, input: Partial<SupplierInput>) => updateSupplierAt(b, code, input),
    listPurchaseOrders: (params: ListParams) => listPurchaseOrdersAt(b, params),
    getPurchaseOrder: (code: string) => getPurchaseOrderAt(b, code),
    createPurchaseOrder: (input: PoInput) => createPurchaseOrderAt(b, input),
    updatePurchaseOrder: (code: string, input: PoInput) => updatePurchaseOrderAt(b, code, input),
    orderPurchaseOrder: (code: string, email = true) => orderPurchaseOrderAt(b, code, email),
    receivePurchaseOrder: (code: string) => receivePurchaseOrderAt(b, code),
    cancelPurchaseOrder: (code: string, reason: string) => cancelPurchaseOrderAt(b, code, reason),
    closePurchaseOrder: (code: string, reason: string) => closePurchaseOrderAt(b, code, reason),
    duplicatePurchaseOrder: (code: string) => duplicatePurchaseOrderAt(b, code),
    purchaseOrderPdf: (code: string) => purchaseOrderPdfAt(b, code),
    getReorderSuggestions: () => getReorderSuggestionsAt(b),
    createPoFromSuggestions: (supplierCode: string, lines: { medicineCode: string; qtyOrdered: number }[]) => createPoFromSuggestionsAt(b, supplierCode, lines),
    createPosFromItems: (medicineCodes: string[]) => createPosFromItemsAt(b, medicineCodes),
  }
}
export type PurchasingApi = ReturnType<typeof purchasingApi>

/** The KDC+ Store's calls, as before (StoreOverviewScreen and older importers). */
const HOUSE = purchasingApi('/admin/store')
export const { listSuppliers, searchSuppliers, getSupplier, createSupplier, updateSupplier, listPurchaseOrders, getPurchaseOrder, createPurchaseOrder, updatePurchaseOrder, orderPurchaseOrder, receivePurchaseOrder, cancelPurchaseOrder, closePurchaseOrder, duplicatePurchaseOrder, purchaseOrderPdf, getReorderSuggestions, createPoFromSuggestions, createPosFromItems } = HOUSE

/* ---------------------------------------------------------------- dashboard */

export interface ValueAtRisk {
  batches: number
  qty: number
  valueAtMrp: number
  valueAtCost: number | null
}

/** GET /admin/store/analytics?from=&to= (money by permission: see the server). */
export interface StoreAnalytics {
  range: { from: string; to: string; days: number }
  previous: { from: string; to: string }
  sales: { orders: number; value: number; avgOrderValue: number; previous: { orders: number; value: number }; daily: { date: string; orders: number; value: number }[] }
  orders: { toConfirm: number; toPack: number; packed: number; outForDelivery: number; waiting: { code: string; total: number; placedAt: string | null; patientName: string; rxPending: boolean }[] }
  stock: {
    skus: number
    inStock: number
    low: number
    out: number
    expiring: number
    onHand: number
    valueAtMrp: number
    valueAtCost: number | null
    attention: { medicineCode: string; name: string; available: number; reorderLevel: number; status: string; daysOfCover: number | null }[]
    attentionCount: number
  }
  expiry: { expired: ValueAtRisk; d30: ValueAtRisk; d90: ValueAtRisk; nearExpiryDays: number }
  topMovers: { medicineCode: string; name: string; units: number; value: number; available: number }[]
  slowMovers: { medicineCode: string; name: string; onHand: number; mrpValue: number; costValue: number | null; unitsSold: number; lastSoldAt: string | null }[]
  purchaseOrders: { open: number; openValue: number | null; overdue: number; overdueValue: number | null; overdueList: { code: string; status: PoStatus; supplierName: string; expectedDate: string | null; daysOverdue: number; outstandingQty: number; value: number | null }[] }
  draftReceipts: { count: number; list: { code: string; supplierName: string; createdAt: string | null; purchaseOrderCode: string | null; lineCount: number }[] }
  purchases: { thisMonth: number; lastMonth: number; lastMonthToDate: number; weekly: { weekStart: string; receipts: number; value: number }[] } | null
  activity: { at: string; kind: 'receipt' | 'dispatch' | 'adjustment' | 'purchase_order'; type: string; title: string; refCode: string | null; qty: number | null; actorName: string | null; note: string | null }[]
}

const risk = (v: unknown): ValueAtRisk => {
  const x = (v ?? {}) as Raw
  return { batches: num(x.batches), qty: num(x.qty), valueAtMrp: num(x.valueAtMrp), valueAtCost: numOrNull(x.valueAtCost) }
}

export async function getStoreAnalytics(range: { from?: string; to?: string } = {}): Promise<StoreAnalytics> {
  const r = await api.get<Raw>(`${BASE}/analytics`, { from: range.from || undefined, to: range.to || undefined })
  const e = (r.expiry ?? {}) as Raw
  const st = (r.stock ?? {}) as Raw
  const po = (r.purchaseOrders ?? {}) as Raw
  const list = <T>(v: unknown, fn: (x: Raw) => T): T[] => (Array.isArray(v) ? (v as Raw[]).map(fn) : [])
  const sales = (r.sales ?? {}) as Raw
  const orders = (r.orders ?? {}) as Raw
  const drafts = (r.draftReceipts ?? {}) as Raw
  const p = r.purchases as Raw | null
  return {
    range: r.range as StoreAnalytics['range'],
    previous: r.previous as StoreAnalytics['previous'],
    sales: { orders: num(sales.orders), value: num(sales.value), avgOrderValue: num(sales.avgOrderValue), previous: { orders: num((sales.previous as Raw)?.orders), value: num((sales.previous as Raw)?.value) }, daily: list(sales.daily, (d) => ({ date: str(d.date), orders: num(d.orders), value: num(d.value) })) },
    orders: { toConfirm: num(orders.toConfirm), toPack: num(orders.toPack), packed: num(orders.packed), outForDelivery: num(orders.outForDelivery), waiting: list(orders.waiting, (o) => ({ code: str(o.code), total: num(o.total), placedAt: strOrNull(o.placedAt), patientName: str(o.patientName), rxPending: Boolean(o.rxPending) })) },
    stock: {
      skus: num(st.skus), inStock: num(st.inStock), low: num(st.low), out: num(st.out), expiring: num(st.expiring), onHand: num(st.onHand), valueAtMrp: num(st.valueAtMrp), valueAtCost: numOrNull(st.valueAtCost),
      attention: list(st.attention, (a) => ({ medicineCode: str(a.medicineCode), name: str(a.name), available: num(a.available), reorderLevel: num(a.reorderLevel), status: str(a.status), daysOfCover: numOrNull(a.daysOfCover) })),
      attentionCount: num(st.attentionCount),
    },
    expiry: { expired: risk(e.expired), d30: risk(e.d30), d90: risk(e.d90), nearExpiryDays: num(e.nearExpiryDays, 90) },
    topMovers: list(r.topMovers, (m) => ({ medicineCode: str(m.medicineCode), name: str(m.name), units: num(m.units), value: num(m.value), available: num(m.available) })),
    slowMovers: list(r.slowMovers, (m) => ({ medicineCode: str(m.medicineCode), name: str(m.name), onHand: num(m.onHand), mrpValue: num(m.mrpValue), costValue: numOrNull(m.costValue), unitsSold: num(m.unitsSold), lastSoldAt: strOrNull(m.lastSoldAt) })),
    purchaseOrders: { open: num(po.open), openValue: numOrNull(po.openValue), overdue: num(po.overdue), overdueValue: numOrNull(po.overdueValue), overdueList: list(po.overdueList, (x) => ({ code: str(x.code), status: str(x.status) as PoStatus, supplierName: str(x.supplierName), expectedDate: dayOf(x.expectedDate), daysOverdue: num(x.daysOverdue), outstandingQty: num(x.outstandingQty), value: numOrNull(x.value) })) },
    draftReceipts: { count: num(drafts.count), list: list(drafts.list, (d) => ({ code: str(d.code), supplierName: str(d.supplierName), createdAt: strOrNull(d.createdAt), purchaseOrderCode: strOrNull(d.purchaseOrderCode), lineCount: num(d.lineCount) })) },
    purchases: p ? { thisMonth: num(p.thisMonth), lastMonth: num(p.lastMonth), lastMonthToDate: num(p.lastMonthToDate), weekly: list(p.weekly, (w) => ({ weekStart: str(w.weekStart), receipts: num(w.receipts), value: num(w.value) })) } : null,
    activity: list(r.activity, (a) => ({ at: str(a.at), kind: str(a.kind) as StoreAnalytics['activity'][number]['kind'], type: str(a.type), title: str(a.title), refCode: strOrNull(a.refCode), qty: numOrNull(a.qty), actorName: strOrNull(a.actorName), note: strOrNull(a.note) })),
  }
}
