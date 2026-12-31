/**
 * Pharmacy Phase 1 on the KDC+ backend: the partner's own stock (batches, movements,
 * expiry), receiving stock against supplier invoices, and FEFO batch picks when
 * packing. Live only, like the rest of the pharmacy portal.
 *
 * ★ in the spec = owner only. The server enforces it and omits owner-only fields
 * (purchase costs) for employees; the screens also hide those actions.
 *
 * The admin panel's read-only mirrors (Admin → Pharmacy → partner → Inventory /
 * Movements) return the same rows, so the mappers here are shared.
 *
 * The same calls serve two stores: a partner's own (`/pharmacy-portal/*`, for its
 * owner and staff) and the KDC+ Store run from the admin panel (`/admin/store/*`,
 * same shapes). `inventoryApi(base)` binds them to one.
 */
import { api } from '@/lib/api/http'
import { pagedList } from '@/lib/api/list'
import type { ListParams, Paged } from '@/types'
import { photoSrc } from './patient-consult'
import { rowsOf } from './staff'

/** Where a store's endpoints live: the partner portal, or the KDC+ house store (admin). */
export type StoreApiBase = '/pharmacy-portal' | '/admin/store'

/* ---------------------------------------------------------------- helpers */

const num = (v: unknown, fallback = 0) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}
const numOrNull = (v: unknown) => (v === null || v === undefined || v === '' ? null : num(v))
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const strOrNull = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v))
/** YYYY-MM-DD of a date or datetime the server sends. */
export const dayOf = (v: unknown) => (v ? String(v).slice(0, 10) : null)

type Raw = Record<string, unknown>
const pageOf = <A, B>(p: Paged<A> | A[] | { rows: A[] }, fn: (r: A) => B): Paged<B> => {
  const rows = rowsOf(p as A[] | { rows: A[] })
  const pg = p as Partial<Paged<A>>
  return { rows: rows.map(fn), total: num(pg.total, rows.length), page: num(pg.page, 1), pageSize: num(pg.pageSize, rows.length || 25) }
}

/* ---------------------------------------------------------------- expiry tiers */

/** expired / ≤30 days / ≤ near-expiry days (90 by default) / later. */
export type ExpiryTier = 'expired' | '30' | '90' | 'later'
export const TIER_LABEL: Record<ExpiryTier, string> = { expired: 'Expired', '30': '≤ 30 days', '90': '≤ 90 days', later: 'Later' }

/** Days from today (platform time zone, India) to an expiry date; negative = past. */
export function daysLeft(expiry: string | null): number | null {
  if (!expiry) return null
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }))
  const t0 = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  const [y, m, d] = expiry.slice(0, 10).split('-').map(Number)
  return Math.round((Date.UTC(y, m - 1, d) - t0) / 86_400_000)
}

export function tierOf(expiry: string | null, server?: unknown, nearDays = 90): ExpiryTier | null {
  const s = String(server ?? '').toLowerCase()
  if (s === 'expired') return 'expired'
  if (s === '30' || s === 'expiring30' || s === 'le30' || s === 'critical') return '30'
  if (s === '90' || s === 'expiring90' || s === 'le90' || s === 'near' || s === 'near_expiry') return '90'
  if (s === 'later' || s === 'ok' || s === 'fresh') return 'later'
  const d = daysLeft(expiry)
  if (d === null) return null
  return d < 0 ? 'expired' : d <= 30 ? '30' : d <= nearDays ? '90' : 'later'
}

/* ---------------------------------------------------------------- inventory */

/** One combined state per medicine, worst first (the server decides). */
export type StockStatus = 'out' | 'low' | 'expiring' | 'ok'

export interface InventoryRow {
  medicineCode: string
  name: string
  pack: string
  strength: string | null
  category: string | null
  onHand: number
  reserved: number
  available: number
  nearestExpiry: string | null
  batches: number
  reorderLevel: number
  low: boolean
  hasExpired: boolean
  hasNearExpiry: boolean
  status: StockStatus
  nearestExpiryTier: ExpiryTier | null
  reorderQty: number | null
  /** Packs sold in the last 30 days, per day, and available ÷ that (null when nothing sold). */
  sold30: number | null
  avgDailySales: number | null
  daysOfCover: number | null
  /** On hand at batch MRP; at purchase cost only for the owner (⇔ pharmacy.approve). */
  mrpValue: number | null
  costValue: number | null
  /** Wave 3: the store marked it not available to order (its stock here isn't sold or reserved). */
  markedUnavailable?: boolean
}

const statusOf = (r: Raw, available: number): StockStatus => {
  const s = str(r.status)
  if (s === 'out' || s === 'low' || s === 'expiring' || s === 'ok') return s
  return available <= 0 ? 'out' : r.low ? 'low' : r.hasExpired || r.hasNearExpiry ? 'expiring' : 'ok'
}

export const toInventoryRow = (r: Raw): InventoryRow => {
  const onHand = num(r.onHand)
  const reserved = num(r.reserved)
  return {
    medicineCode: str(r.medicineCode ?? r.code),
    name: str(r.name ?? r.medicineName),
    pack: str(r.pack),
    strength: strOrNull(r.strength),
    category: strOrNull(r.category),
    onHand,
    reserved,
    available: num(r.available, onHand - reserved),
    nearestExpiry: dayOf(r.nearestExpiry),
    batches: Array.isArray(r.batches) ? r.batches.length : num(r.batches),
    reorderLevel: num(r.reorderLevel),
    low: Boolean(r.low),
    hasExpired: Boolean(r.hasExpired),
    hasNearExpiry: Boolean(r.hasNearExpiry),
    status: statusOf(r, num(r.available, onHand - reserved)),
    nearestExpiryTier: r.nearestExpiryTier ? tierOf(dayOf(r.nearestExpiry), r.nearestExpiryTier) : tierOf(dayOf(r.nearestExpiry)),
    reorderQty: numOrNull(r.reorderQty),
    sold30: numOrNull(r.sold30),
    avgDailySales: numOrNull(r.avgDailySales),
    daysOfCover: numOrNull(r.daysOfCover),
    mrpValue: numOrNull(r.mrpValue),
    costValue: numOrNull(r.costValue),
    markedUnavailable: Boolean(r.markedUnavailable),
  }
}

/** Server sort keys for the inventory columns (the rest aren't sortable). */
const INVENTORY_SORT: Record<string, string> = { name: 'name', onHand: 'onHand', available: 'available', daysOfCover: 'daysOfCover', value: 'value', nearestExpiry: 'nearestExpiry', reorderLevel: 'reorderLevel' }

/** The list's query: `stock` low|out|ok, `expiry` expired|30|90, `sort` key:dir. */
export const inventoryQuery = (p: ListParams) => ({
  q: p.q?.trim().slice(0, 100) || undefined,
  stock: p.filters?.stock || undefined,
  expiry: p.filters?.expiry || undefined,
  sort: p.sort && INVENTORY_SORT[p.sort.key] ? `${INVENTORY_SORT[p.sort.key]}:${p.sort.dir}` : undefined,
  page: p.page,
  limit: Math.min(p.pageSize, 100),
})

/** Counts for the quick filters (after the search) and totals of the filtered list. */
export interface InventorySummary {
  counts: Record<'all' | 'out' | 'low' | 'ok' | 'expiring' | 'expired' | '30' | '90', number>
  totals: { medicines: number; onHand: number; available: number; mrpValue: number; costValue: number | null }
}
export type InventoryPage = Paged<InventoryRow> & { summary: InventorySummary | null }

const summaryOf = (r: Raw): InventorySummary | null => {
  const c = r.counts as Raw | undefined
  const t = r.totals as Raw | undefined
  if (!c || !t) return null
  const counts = Object.fromEntries(['all', 'out', 'low', 'ok', 'expiring', 'expired', '30', '90'].map((k) => [k, num(c[k])])) as InventorySummary['counts']
  return { counts, totals: { medicines: num(t.medicines), onHand: num(t.onHand), available: num(t.available), mrpValue: num(t.mrpValue), costValue: numOrNull(t.costValue) } }
}

/** GET {base}/inventory?q=&stock=&expiry=&sort=&page=&limit= */
async function listInventory(b: StoreApiBase, params: ListParams): Promise<InventoryPage> {
  if (params.pageSize > 100) return { ...(await pagedList(params, async (p) => pageOf(await api.get<Paged<Raw>>(`${b}/inventory`, inventoryQuery(p)), toInventoryRow))), summary: null }
  const r = await api.get<Paged<Raw> & Raw>(`${b}/inventory`, inventoryQuery(params))
  return { ...pageOf(r, toInventoryRow), summary: summaryOf(r) }
}

export type BatchStatus = 'active' | 'quarantined' | 'recalled'

export interface Batch {
  id: string
  batchNo: string
  mfgDate: string | null
  expiryDate: string | null
  qtyOnHand: number
  qtyReserved: number
  mrp: number
  /** Owner only (omitted for employees). Excl. GST. */
  purchaseRate: number | null
  purchaseGstRate: number | null
  supplierName: string | null
  rackLocation: string | null
  status: BatchStatus
  tier: ExpiryTier | null
}

const toBatch = (b: Raw): Batch => ({
  id: str(b.id ?? b.batchId),
  batchNo: str(b.batchNo),
  mfgDate: dayOf(b.mfgDate),
  expiryDate: dayOf(b.expiryDate),
  qtyOnHand: num(b.qtyOnHand),
  qtyReserved: num(b.qtyReserved),
  mrp: num(b.mrp),
  purchaseRate: numOrNull(b.purchaseRate),
  purchaseGstRate: numOrNull(b.purchaseGstRate),
  supplierName: strOrNull(b.supplierName),
  rackLocation: strOrNull(b.rackLocation),
  status: (str(b.status) || 'active') as BatchStatus,
  tier: tierOf(dayOf(b.expiryDate), b.tier),
})

export interface InventoryDetail {
  medicine: { code: string; name: string; pack: string; strength: string | null; manufacturer: string | null; generic: string | null; mrp: number | null; price: number | null; gstRate: number | null; hsnCode: string | null; rx: boolean; photoUrl: string | null; /** No picture yet, or this pharmacy added it. */ photoEditable: boolean }
  reorderLevel: number
  reorderQty: number | null
  /** Sellable now (the server applies the minimum shelf life). */
  available: number | null
  batches: Batch[]
  /** Wave 3: the store marked it not available to order. */
  markedUnavailable?: boolean
}

/** GET {base}/inventory/:medicineCode */
async function getInventoryItem(b: StoreApiBase, code: string): Promise<InventoryDetail> {
  const r = await api.get<Raw>(`${b}/inventory/${encodeURIComponent(code)}`)
  const m = (r.medicine ?? {}) as Raw
  return {
    medicine: {
      code: str(m.code ?? m.medicineCode ?? code),
      name: str(m.name),
      pack: str(m.pack),
      strength: strOrNull(m.strength),
      manufacturer: strOrNull(m.manufacturer),
      generic: strOrNull(m.generic),
      mrp: numOrNull(m.mrp),
      price: numOrNull(m.price),
      gstRate: numOrNull(m.gstRate),
      hsnCode: strOrNull(m.hsnCode),
      rx: Boolean(m.rxRequired ?? m.rx),
      photoUrl: photoSrc(strOrNull(m.photoUrl)),
      photoEditable: Boolean(m.photoEditable),
    },
    reorderLevel: num(r.reorderLevel),
    reorderQty: numOrNull(r.reorderQty),
    available: numOrNull(r.available),
    batches: (Array.isArray(r.batches) ? (r.batches as Raw[]) : []).map(toBatch),
    markedUnavailable: Boolean(r.markedUnavailable),
  }
}

/** PATCH {base}/inventory/batches/:id {rackLocation?, status? (owner)} */
async function updateBatch(b: StoreApiBase, id: string, input: { rackLocation?: string | null; status?: 'active' | 'quarantined' }): Promise<void> {
  await api.patch(`${b}/inventory/batches/${encodeURIComponent(id)}`, input)
}

export const ADJUST_TYPES = ['adjust_in', 'adjust_out', 'damage', 'expiry_writeoff'] as const
export type AdjustType = (typeof ADJUST_TYPES)[number]
export const ADJUST_REASONS = ['count_correction', 'damaged', 'expired', 'theft_loss', 'other'] as const
export type AdjustReason = (typeof ADJUST_REASONS)[number]
export const ADJUST_TYPE_LABEL: Record<AdjustType, string> = { adjust_in: 'Add stock (count correction in)', adjust_out: 'Remove stock (count correction out)', damage: 'Damaged — write off', expiry_writeoff: 'Expired — write off' }
export const ADJUST_REASON_LABEL: Record<AdjustReason, string> = { count_correction: 'Count correction', damaged: 'Damaged', expired: 'Expired', theft_loss: 'Theft / loss', other: 'Other' }

/** ★ POST {base}/inventory/adjust */
async function adjustStock(b: StoreApiBase, input: { batchId: string; type: AdjustType; qty: number; reason: AdjustReason; note?: string }): Promise<void> {
  const batchId = /^\d+$/.test(input.batchId) ? Number(input.batchId) : input.batchId
  await api.post(`${b}/inventory/adjust`, { batchId, type: input.type, qty: input.qty, reason: input.reason, ...(input.note?.trim() ? { note: input.note.trim().slice(0, 255) } : {}) })
}

/** ★ PUT {base}/inventory/:medicineCode/settings */
async function saveReorderSettings(b: StoreApiBase, code: string, input: { reorderLevel: number; reorderQty?: number | null }): Promise<void> {
  await api.put(`${b}/inventory/${encodeURIComponent(code)}/settings`, { reorderLevel: input.reorderLevel, ...(input.reorderQty ? { reorderQty: input.reorderQty } : {}) })
}

/* ---------------------------------------------------------------- movements */

/** ★ PUT {base}/inventory/reorder-levels: one level for many medicines (reorder qty kept unless given). */
async function saveReorderLevels(b: StoreApiBase, input: { medicineCodes: string[]; reorderLevel: number; reorderQty?: number | null }): Promise<{ updated: number }> {
  const r = await api.put<Raw>(`${b}/inventory/reorder-levels`, input)
  return { updated: num(r.updated, input.medicineCodes.length) }
}

export const MOVEMENT_TYPES = ['receipt', 'reserve', 'release', 'dispatch', 'adjust_in', 'adjust_out', 'damage', 'expiry_writeoff', 'return_in', 'supplier_return', 'count_correction', 'opening', 'counter_sale', 'counter_void'] as const
export const MOVEMENT_LABEL: Record<string, string> = { receipt: 'Received', reserve: 'Reserved', release: 'Released', dispatch: 'Dispatched', adjust_in: 'Adjusted in', adjust_out: 'Adjusted out', damage: 'Damaged', expiry_writeoff: 'Expiry write-off', return_in: 'Returned to stock', supplier_return: 'Returned to supplier', count_correction: 'Stock count correction', opening: 'Opening stock', counter_sale: 'Counter sale', counter_void: 'Counter sale voided' }

export interface Movement {
  id: string
  at: string
  type: string
  medicineCode: string
  medicineName: string
  batchNo: string
  qtyDelta: number
  balanceAfter: number
  reservedDelta: number
  refType: string | null
  refCode: string | null
  reason: string | null
  note: string | null
  actorName: string | null
}

export const toMovement = (r: Raw): Movement => ({
  id: str(r.id),
  at: str(r.at ?? r.createdAt),
  type: str(r.type),
  medicineCode: str(r.medicineCode),
  medicineName: str(r.medicineName ?? r.name),
  batchNo: str(r.batchNo),
  qtyDelta: num(r.qtyDelta),
  balanceAfter: num(r.balanceAfter),
  reservedDelta: num(r.reservedDelta),
  refType: strOrNull(r.refType),
  refCode: strOrNull(r.refCode),
  reason: strOrNull(r.reason),
  note: strOrNull(r.note),
  actorName: strOrNull(r.actorName),
})

/** Filters: medicineCode, batchId, type, from, to (YYYY-MM-DD). */
export const movementQuery = (p: ListParams) => {
  const f = p.filters ?? {}
  return { medicineCode: f.medicineCode || undefined, batchId: f.batchId || undefined, type: f.type || undefined, from: f.from || undefined, to: f.to || undefined, q: p.q?.trim().slice(0, 100) || undefined, page: p.page, limit: Math.min(p.pageSize, 100) }
}

/** GET {base}/inventory/movements?medicineCode=&batchId=&type=&from=&to=&page=&limit= */
/** A list page with the server's per-tab `counts` and money/quantity `totals` (null when the server sends none). */
export type SummaryPage<T> = Paged<T> & { counts: Record<string, number> | null; totals: Record<string, number> | null }

const numbers = (v: unknown): Record<string, number> | null => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v as Raw).map(([k, x]) => [k, num(x)])) : null)

/** One page with its summary; an export (more than a server page) pages through without it. */
async function summaryList<T>(params: ListParams, get: (p: ListParams) => Promise<Raw>, fn: (r: Raw) => T): Promise<SummaryPage<T>> {
  if (params.pageSize > 100) return { ...(await pagedList(params, async (p) => pageOf((await get(p)) as unknown as Paged<Raw>, fn))), counts: null, totals: null }
  const r = await get(params)
  return { ...pageOf(r as unknown as Paged<Raw>, fn), counts: numbers(r.counts), totals: numbers(r.totals) }
}

/** Plus `counts` per movement type (every other filter applied) and `totals{packsIn, packsOut}`. */
function listMovements(b: StoreApiBase, params: ListParams): Promise<SummaryPage<Movement>> {
  return summaryList(params, (p) => api.get<Raw>(`${b}/inventory/movements`, movementQuery(p)), toMovement)
}

/* ---------------------------------------------------------------- alerts & expiry */

export interface AlertItem {
  medicineCode: string
  name: string
  batchNo: string | null
  expiryDate: string | null
  available: number
}

export interface InventoryAlerts {
  lowStock: number
  outOfStock: number
  expired: number
  expiring30: number
  expiring90: number
  items: { lowStock: AlertItem[]; expired: AlertItem[]; expiring30: AlertItem[] }
}

const toAlertItem = (r: Raw): AlertItem => ({ medicineCode: str(r.medicineCode), name: str(r.name ?? r.medicineName), batchNo: strOrNull(r.batchNo), expiryDate: dayOf(r.expiryDate), available: num(r.available) })

/** GET {base}/inventory/alerts */
async function getAlerts(b: StoreApiBase): Promise<InventoryAlerts> {
  const r = await api.get<Raw>(`${b}/inventory/alerts`)
  const items = (r.items ?? {}) as Record<string, Raw[] | undefined>
  return {
    lowStock: num(r.lowStock),
    outOfStock: num(r.outOfStock),
    expired: num(r.expired),
    expiring30: num(r.expiring30),
    expiring90: num(r.expiring90),
    items: { lowStock: (items.lowStock ?? []).map(toAlertItem), expired: (items.expired ?? []).map(toAlertItem), expiring30: (items.expiring30 ?? []).map(toAlertItem) },
  }
}

export interface ExpiryRow {
  /** Wave 4: the batch, for "Return to supplier". */
  batchId: string
  medicineCode: string
  name: string
  batchNo: string
  expiryDate: string | null
  daysLeft: number | null
  qtyOnHand: number
  mrp: number
  /** On hand × batch MRP. */
  mrpValue: number
  /** Owner only. */
  valueAtCost: number | null
  supplierName: string | null
}

/** Per tier, whatever tier is shown: batches, packs and value at risk (cost for the owner only). */
export type ExpiryBuckets = Record<ExpiryTier, { batches: number; qtyOnHand: number; mrpValue: number; valueAtCost: number | null }>
export interface ExpiryReport {
  rows: ExpiryRow[]
  buckets: ExpiryBuckets | null
}

/** GET {base}/reports/expiry?tier=expired|30|90|later */
async function getExpiryReport(b: StoreApiBase, tier: ExpiryTier): Promise<ExpiryReport> {
  const r = await api.get<Raw[] | { rows: Raw[]; buckets?: Raw }>(`${b}/reports/expiry`, { tier })
  const rows = rowsOf(r).map((x) => {
    const expiryDate = dayOf(x.expiryDate)
    const qtyOnHand = num(x.qtyOnHand)
    return { batchId: str(x.batchId ?? x.id), medicineCode: str(x.medicineCode), name: str(x.name ?? x.medicineName), batchNo: str(x.batchNo), expiryDate, daysLeft: numOrNull(x.daysLeft) ?? daysLeft(expiryDate), qtyOnHand, mrp: num(x.mrp), mrpValue: num(x.mrpValue, qtyOnHand * num(x.mrp)), valueAtCost: numOrNull(x.valueAtCost), supplierName: strOrNull(x.supplierName) }
  })
  const raw = Array.isArray(r) ? undefined : r.buckets
  const buckets = raw ? (Object.fromEntries((['expired', '30', '90', 'later'] as const).map((t) => { const x = (raw[t] ?? {}) as Raw; return [t, { batches: num(x.batches), qtyOnHand: num(x.qtyOnHand), mrpValue: num(x.mrpValue), valueAtCost: numOrNull(x.valueAtCost) }] })) as ExpiryBuckets) : null
  return { rows, buckets }
}

/* ---------------------------------------------------------------- catalogue */

export interface CatalogueItem {
  code: string
  name: string
  pack: string
  strength: string | null
  manufacturer: string | null
  mrp: number
  price: number
  gstRate: number | null
  hsnCode: string | null
  /** Composition (generic substitution compares the set); empty when the server didn't send it. */
  salts: string[]
}

/** GET {base}/catalogue?q= (active medicines only). */
/** A supplier bill's line found in the catalogue (POST {base}/catalogue/match). */
export interface CatalogueMatch {
  row: number
  match: 'code' | 'name' | 'similar' | null
  medicine: MatchedMedicine | null
  candidates: MatchedMedicine[]
}
export interface MatchedMedicine {
  code: string
  name: string
  pack: string
  strength: string | null
  price: number
  mrp: number
  gstRate: number | null
}

/** Finds bill lines in the catalogue by KDC+ code or name (up to 2,000 a call). */
async function matchCatalogue(b: StoreApiBase, items: { row: number; medicineCode: string | null; name: string | null; pack: string | null }[]): Promise<CatalogueMatch[]> {
  return (await api.post<{ items: CatalogueMatch[] }>(`${b}/catalogue/match`, { items })).items
}

async function searchCatalogue(b: StoreApiBase, q: string): Promise<CatalogueItem[]> {
  const r = await api.get<Raw[] | { rows: Raw[] }>(`${b}/catalogue`, { q: q.trim().slice(0, 100) || undefined })
  return rowsOf(r).map((m) => ({ code: str(m.code ?? m.medicineCode), name: str(m.name), pack: str(m.pack), strength: strOrNull(m.strength), manufacturer: strOrNull(m.manufacturer), mrp: num(m.mrp), price: num(m.price), gstRate: numOrNull(m.gstRate), hsnCode: strOrNull(m.hsnCode), salts: Array.isArray(m.salts) ? m.salts.map(String) : [] }))
}

/* ---------------------------------------------------------------- receipts (GRN) */

export type ReceiptStatus = 'draft' | 'posted' | 'cancelled'

export interface ReceiptLine {
  medicineCode: string
  /** For display; the server sends it back on reads. */
  medicineName: string
  pack: string
  batchNo: string
  mfgDate: string | null
  expiryDate: string | null
  qty: number
  freeQty: number
  /** Null when the caller can't see purchase costs (inventory.costs); send it back null with `id` to keep the saved rate. */
  purchaseRate: number | null
  discountPct: number | null
  gstRate: number
  mrp: number
  rackLocation: string | null
  /** The saved line (reads only); lets a draft keep a rate hidden from the person editing it. */
  id?: string | null
  /** The purchase-order line it receives against (KDC+ Store receipts made from a PO). */
  poLineId?: string | null
}

export interface Receipt {
  code: string
  status: ReceiptStatus
  supplierName: string
  supplierGstin: string | null
  supplierInvoiceNo: string
  supplierInvoiceDate: string | null
  attachmentFileId: string | null
  attachmentName: string | null
  /** Owner only (the server leaves purchase money out for employees). */
  totals: { taxable: number; gst: number; total: number } | null
  lineCount: number
  lines: ReceiptLine[]
  createdBy: string | null
  postedBy: string | null
  postedAt: string | null
  createdAt: string | null
  /** KDC+ Store: the purchase order this receipt was made from, and its supplier. */
  purchaseOrderCode: string | null
  supplierCode: string | null
}

const nameOf = (v: unknown) => (v && typeof v === 'object' ? strOrNull((v as Raw).name) : strOrNull(v))

const toReceiptLine = (l: Raw): ReceiptLine => {
  const med = (l.medicine ?? {}) as Raw
  return {
    medicineCode: str(l.medicineCode ?? med.code),
    medicineName: str(l.medicineName ?? l.name ?? med.name),
    pack: str(l.pack ?? med.pack),
    batchNo: str(l.batchNo),
    mfgDate: dayOf(l.mfgDate),
    expiryDate: dayOf(l.expiryDate),
    qty: num(l.qty),
    freeQty: num(l.freeQty),
    purchaseRate: numOrNull(l.purchaseRate),
    discountPct: numOrNull(l.discountPct),
    gstRate: num(l.gstRate),
    mrp: num(l.mrp),
    rackLocation: strOrNull(l.rackLocation),
    id: strOrNull(l.id),
    poLineId: strOrNull(l.poLineId),
  }
}

export const toReceipt = (r: Raw): Receipt => {
  const t = r.totals as Raw | undefined
  const lines = (Array.isArray(r.lines) ? (r.lines as Raw[]) : []).map(toReceiptLine)
  const att = r.attachment as Raw | null | undefined
  return {
    code: str(r.code ?? r.id),
    status: (str(r.status) || 'draft') as ReceiptStatus,
    supplierName: str(r.supplierName),
    supplierGstin: strOrNull(r.supplierGstin),
    supplierInvoiceNo: str(r.supplierInvoiceNo),
    supplierInvoiceDate: dayOf(r.supplierInvoiceDate),
    attachmentFileId: strOrNull(r.attachmentFileId ?? att?.id),
    attachmentName: strOrNull(att?.name ?? r.attachmentName),
    totals: t ? { taxable: num(t.taxable), gst: num(t.gst), total: num(t.total) } : null,
    lineCount: num(r.lineCount, lines.length),
    lines,
    createdBy: nameOf(r.createdBy),
    postedBy: nameOf(r.postedBy),
    postedAt: strOrNull(r.postedAt),
    createdAt: strOrNull(r.createdAt),
    purchaseOrderCode: strOrNull(r.purchaseOrderCode ?? (r.purchaseOrder as Raw | null | undefined)?.code),
    supplierCode: strOrNull(r.supplierCode ?? (r.supplier as Raw | null | undefined)?.code),
  }
}

/** GET {base}/receipts?status=&q=&page=: plus `counts` per status and (owner) `totals{taxable, gst, total}` (posted ones when no status). */
function listReceipts(b: StoreApiBase, params: ListParams): Promise<SummaryPage<Receipt>> {
  return summaryList(params, (p) => api.get<Raw>(`${b}/receipts`, { status: p.filters?.status || undefined, q: p.q?.trim().slice(0, 100) || undefined, page: p.page, limit: Math.min(p.pageSize, 100) }), toReceipt)
}

async function getReceipt(b: StoreApiBase, code: string): Promise<Receipt> {
  return toReceipt(await api.get<Raw>(`${b}/receipts/${encodeURIComponent(code)}`))
}

export interface ReceiptInput {
  supplierName: string
  supplierGstin?: string | null
  supplierInvoiceNo: string
  supplierInvoiceDate: string
  attachmentFileId?: string | null
  /** KDC+ Store only: the store supplier (null unlinks it); left out in the partner portal. */
  supplierCode?: string | null
  lines: Omit<ReceiptLine, 'medicineName' | 'pack'>[]
}

/** Amounts go with at most 2 decimals. */
const money = (n: number) => Math.round(n * 100) / 100

/** The body the server takes; empty optional values are left out. */
function receiptBody(input: ReceiptInput) {
  const id = input.attachmentFileId
  return {
    supplierName: input.supplierName.trim(),
    ...(input.supplierGstin?.trim() ? { supplierGstin: input.supplierGstin.trim().toUpperCase() } : {}),
    supplierInvoiceNo: input.supplierInvoiceNo.trim(),
    supplierInvoiceDate: input.supplierInvoiceDate,
    // null detaches a file removed from a draft.
    attachmentFileId: id ? (/^\d+$/.test(id) ? Number(id) : id) : null,
    ...(input.supplierCode !== undefined ? { supplierCode: input.supplierCode } : {}),
    lines: input.lines.map((l) => ({
      medicineCode: l.medicineCode,
      batchNo: l.batchNo.trim().toUpperCase(),
      ...(l.mfgDate ? { mfgDate: l.mfgDate } : {}),
      expiryDate: l.expiryDate ?? '',
      qty: l.qty,
      ...(l.freeQty ? { freeQty: l.freeQty } : {}),
      // A saved rate hidden from this person goes back as null with the line id; the server keeps it.
      ...(l.purchaseRate == null && l.id ? { id: /^\d+$/.test(l.id) ? Number(l.id) : l.id, purchaseRate: null } : { purchaseRate: money(l.purchaseRate ?? 0) }),
      ...(l.purchaseRate != null && l.discountPct ? { discountPct: money(l.discountPct) } : {}),
      gstRate: l.gstRate,
      mrp: money(l.mrp),
      ...(l.rackLocation?.trim() ? { rackLocation: l.rackLocation.trim() } : {}),
      // Kept on lines received against a purchase order, so the PO is updated on post.
      ...(l.poLineId ? { poLineId: /^\d+$/.test(l.poLineId) ? Number(l.poLineId) : l.poLineId } : {}),
    })),
  }
}

/** POST {base}/receipts: a new draft. */
async function createReceipt(b: StoreApiBase, input: ReceiptInput): Promise<Receipt> {
  return toReceipt(await api.post<Raw>(`${b}/receipts`, receiptBody(input)))
}

/** PATCH {base}/receipts/:code (drafts only). */
async function updateReceipt(b: StoreApiBase, code: string, input: ReceiptInput): Promise<Receipt> {
  return toReceipt(await api.patch<Raw>(`${b}/receipts/${encodeURIComponent(code)}`, receiptBody(input)))
}

/** POST {base}/receipts/:code/post: the stock goes in. */
async function postReceipt(b: StoreApiBase, code: string): Promise<Receipt> {
  return toReceipt(await api.post<Raw>(`${b}/receipts/${encodeURIComponent(code)}/post`))
}

/** POST {base}/receipts/:code/cancel (drafts only). */
async function cancelReceipt(b: StoreApiBase, code: string): Promise<Receipt> {
  return toReceipt(await api.post<Raw>(`${b}/receipts/${encodeURIComponent(code)}/cancel`))
}

/** POST /files with purpose pharmacy_receipt: the supplier's invoice (PDF or photo). */
export function uploadSupplierInvoice(file: File) {
  return api.upload(file, 'pharmacy_receipt')
}

/** GET /files/:id/content */
export function fileContent(id: string) {
  return api.file(`/files/${encodeURIComponent(id)}/content`)
}

/** GET {base}/receipts/:code/attachment/content: the saved receipt's supplier invoice, checked by receipt (not by uploader). */
function receiptAttachment(b: StoreApiBase, code: string) {
  return api.file(`${b}/receipts/${encodeURIComponent(code)}/attachment/content`)
}

/** A receipt line's money: free quantity is not charged; discount comes off before GST. */
export function lineAmounts(l: { qty: number; purchaseRate: number | null; discountPct: number | null; gstRate: number }) {
  const gross = (Number(l.qty) || 0) * (Number(l.purchaseRate) || 0)
  const taxable = gross * (1 - Math.min(100, Math.max(0, Number(l.discountPct) || 0)) / 100)
  const gst = (taxable * (Number(l.gstRate) || 0)) / 100
  return { taxable, gst, total: taxable + gst }
}

/* ---------------------------------------------------------------- packing (FEFO) */

export interface PickCandidate {
  batchId: string
  batchNo: string
  expiryDate: string | null
  available: number
}

export interface PickItem {
  orderItemId: string
  medicineCode: string
  name: string
  qty: number
  allocated: { batchId: string; batchNo: string; expiryDate: string | null; qty: number }[]
  candidates: PickCandidate[]
}

/** GET {base}/orders/:code/pick-suggestion: per item, the current allocation and the sellable batches (earliest expiry first). */
async function getPickSuggestion(b: StoreApiBase, code: string): Promise<PickItem[]> {
  const r = await api.get<Raw[] | { rows?: Raw[]; items?: Raw[] }>(`${b}/orders/${encodeURIComponent(code)}/pick-suggestion`)
  const rows = Array.isArray(r) ? r : (r.items ?? r.rows ?? [])
  return rows.map((i) => ({
    orderItemId: str(i.orderItemId ?? i.id),
    medicineCode: str(i.medicineCode),
    name: str(i.name ?? i.medicineName ?? i.medicineCode),
    qty: num(i.qty),
    allocated: (Array.isArray(i.allocated) ? (i.allocated as Raw[]) : []).map((a) => ({ batchId: str(a.batchId ?? a.id), batchNo: str(a.batchNo), expiryDate: dayOf(a.expiryDate), qty: num(a.qty) })),
    candidates: (Array.isArray(i.candidates) ? (i.candidates as Raw[]) : []).map((c) => ({ batchId: str(c.batchId ?? c.id), batchNo: str(c.batchNo), expiryDate: dayOf(c.expiryDate), available: num(c.available) })),
  }))
}

export type BatchPick = { orderItemId: string; batchId: string; qty: number }

/* ---------------------------------------------------------------- one store's calls */

/** The stock calls of one store: the partner portal's own, or the KDC+ Store's (admin). */
export function inventoryApi(b: StoreApiBase) {
  return {
    listInventory: (params: ListParams) => listInventory(b, params),
    getInventoryItem: (code: string) => getInventoryItem(b, code),
    updateBatch: (id: string, input: { rackLocation?: string | null; status?: 'active' | 'quarantined' }) => updateBatch(b, id, input),
    adjustStock: (input: { batchId: string; type: AdjustType; qty: number; reason: AdjustReason; note?: string }) => adjustStock(b, input),
    saveReorderSettings: (code: string, input: { reorderLevel: number; reorderQty?: number | null }) => saveReorderSettings(b, code, input),
    saveReorderLevels: (input: { medicineCodes: string[]; reorderLevel: number; reorderQty?: number | null }) => saveReorderLevels(b, input),
    listMovements: (params: ListParams) => listMovements(b, params),
    getAlerts: () => getAlerts(b),
    getExpiryReport: (tier: ExpiryTier) => getExpiryReport(b, tier),
    searchCatalogue: (q: string) => searchCatalogue(b, q),
    matchCatalogue: (items: Parameters<typeof matchCatalogue>[1]) => matchCatalogue(b, items),
    listReceipts: (params: ListParams) => listReceipts(b, params),
    getReceipt: (code: string) => getReceipt(b, code),
    createReceipt: (input: ReceiptInput) => createReceipt(b, input),
    updateReceipt: (code: string, input: ReceiptInput) => updateReceipt(b, code, input),
    postReceipt: (code: string) => postReceipt(b, code),
    cancelReceipt: (code: string) => cancelReceipt(b, code),
    receiptAttachment: (code: string) => receiptAttachment(b, code),
    getPickSuggestion: (code: string) => getPickSuggestion(b, code),
  }
}
export type InventoryApi = ReturnType<typeof inventoryApi>
