/**
 * Pharmacy Wave 4 in the Partner portal: supplier returns (debit notes), stock counts,
 * the recall inbox and the purchasing CSV reports (`/pharmacy-portal/…`, see
 * docs/pharmacy-wave4-api.md). Suppliers, purchase orders and reorder suggestions are
 * the KDC+ Store's calls bound to the portal (`purchasingApi` in ./store).
 *
 * Money fields (rates, values, totals, credited amounts) come back null without
 * `inventory.costs`; blind counts send null expected quantities and variances without
 * `inventory.approve`. The server enforces every permission.
 */
import { api } from '@/lib/api/http'
import { listQuery, pagedList } from '@/lib/api/list'
import type { ListParams, Paged } from '@/types'
import { dayOf, type StoreApiBase } from './inventory'
import { rowsOf } from './staff'

type Raw = Record<string, unknown>
const enc = encodeURIComponent

const num = (v: unknown, fallback = 0) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}
const numOrNull = (v: unknown) => (v === null || v === undefined || v === '' ? null : num(v))
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const strOrNull = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v))
const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {})
const arr = (v: unknown): Raw[] => (Array.isArray(v) ? (v as Raw[]) : [])
const counts = (v: unknown): Record<string, number> | null => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v as Raw).map(([k, x]) => [k, num(x)])) : null)

type CountedPage<T> = Paged<T> & { counts: Record<string, number> | null }

const pageOf = <B>(r: Raw | Raw[], fn: (x: Raw) => B): CountedPage<B> => {
  const rows = rowsOf(r as Raw[] | { rows: Raw[] })
  const p = (Array.isArray(r) ? {} : r) as Raw
  return { rows: rows.map(fn), total: num(p.total, rows.length), page: num(p.page, 1), pageSize: num(p.pageSize, rows.length || 25), counts: counts(p.counts) }
}

/** Paging for exports (pageSize > 100) keeps the first page's counts. */
async function listWithCounts<T>(path: string, params: ListParams, fn: (x: Raw) => T): Promise<CountedPage<T>> {
  let first: Record<string, number> | null = null
  const page = await pagedList(params, async (p) => {
    const r = pageOf(await api.get<Raw>(path, listQuery(p)), fn)
    first ??= r.counts
    return r
  })
  return { ...page, counts: first }
}

/* ---------------------------------------------------------------- supplier returns */

export const RETURN_STATUSES = ['draft', 'dispatched', 'credited', 'closed', 'cancelled'] as const
export type ReturnStatus = (typeof RETURN_STATUSES)[number]
export const RETURN_STATUS_LABEL: Record<ReturnStatus, string> = { draft: 'Draft', dispatched: 'Dispatched', credited: 'Credited', closed: 'Closed (no credit)', cancelled: 'Cancelled' }
export const RETURN_TONE = { draft: 'neutral', dispatched: 'info', credited: 'success', closed: 'neutral', cancelled: 'neutral' } as const

export const RETURN_REASONS = ['near_expiry', 'expired', 'damaged', 'recall', 'wrong_item'] as const
export type ReturnReason = (typeof RETURN_REASONS)[number]
export const RETURN_REASON_LABEL: Record<ReturnReason, string> = { near_expiry: 'Near expiry', expired: 'Expired', damaged: 'Damaged', recall: 'Recall', wrong_item: 'Wrong item' }

export interface Totals {
  taxable: number
  gst: number
  total: number
}
const totalsOf = (v: unknown): Totals | null => (v && typeof v === 'object' ? { taxable: num((v as Raw).taxable), gst: num((v as Raw).gst), total: num((v as Raw).total) } : null)

export interface SupplierReturnSummary {
  code: string
  status: ReturnStatus
  debitNoteNo: string | null
  debitNoteDate: string | null
  supplier: { code: string; name: string; gstin: string | null; phone?: string | null; email?: string | null; status?: string } | null
  recallCode: string | null
  lineCount: number
  packs: number
  reasons: ReturnReason[]
  notes: string | null
  dispatchNote: string | null
  /** At cost (inventory.costs). */
  totals: Totals | null
  creditNoteNo: string | null
  creditNoteDate: string | null
  creditedAmount: number | null
  dispatchedAt: string | null
  creditedAt: string | null
  closedAt: string | null
  closeReason: string | null
  cancelledAt: string | null
  cancelReason: string | null
  createdAt: string | null
}

export interface SupplierReturnLine {
  id: string
  lineNo: number
  batchId: string
  medicineCode: string
  name: string
  pack: string
  batchNo: string
  expiryDate: string | null
  batchStatus: string
  qty: number
  /** Drafts: what the batch can still give back (on hand − reserved). */
  available: number | null
  reason: ReturnReason
  note: string | null
  rate: number | null
  gstRate: number
  value: number | null
}

export interface SupplierReturn extends SupplierReturnSummary {
  lines: SupplierReturnLine[]
  createdBy: string | null
  dispatchedBy: string | null
  creditedBy: string | null
  closedBy: string | null
  cancelledBy: string | null
}

const toReturnSummary = (r: Raw): SupplierReturnSummary => {
  const s = r.supplier ? obj(r.supplier) : null
  return {
    code: str(r.code),
    status: (str(r.status) || 'draft') as ReturnStatus,
    debitNoteNo: strOrNull(r.debitNoteNo),
    debitNoteDate: dayOf(r.debitNoteDate),
    supplier: s ? { code: str(s.code), name: str(s.name), gstin: strOrNull(s.gstin), phone: strOrNull(s.phone), email: strOrNull(s.email), status: strOrNull(s.status) ?? undefined } : null,
    recallCode: strOrNull(r.recallCode),
    lineCount: num(r.lineCount, arr(r.lines).length),
    packs: num(r.packs, arr(r.lines).reduce((t, l) => t + num(l.qty), 0)),
    reasons: (Array.isArray(r.reasons) ? (r.reasons as string[]) : [...new Set(arr(r.lines).map((l) => str(l.reason)))]) as ReturnReason[],
    notes: strOrNull(r.notes),
    dispatchNote: strOrNull(r.dispatchNote),
    totals: totalsOf(r.totals),
    creditNoteNo: strOrNull(r.creditNoteNo),
    creditNoteDate: dayOf(r.creditNoteDate),
    creditedAmount: numOrNull(r.creditedAmount),
    dispatchedAt: strOrNull(r.dispatchedAt),
    creditedAt: strOrNull(r.creditedAt),
    closedAt: strOrNull(r.closedAt),
    closeReason: strOrNull(r.closeReason),
    cancelledAt: strOrNull(r.cancelledAt),
    cancelReason: strOrNull(r.cancelReason),
    createdAt: strOrNull(r.createdAt),
  }
}

const toReturn = (r: Raw): SupplierReturn => ({
  ...toReturnSummary(r),
  lines: arr(r.lines).map((l, i) => ({
    id: str(l.id),
    lineNo: num(l.lineNo, i + 1),
    batchId: str(l.batchId),
    medicineCode: str(l.medicineCode),
    name: str(l.name),
    pack: str(l.pack),
    batchNo: str(l.batchNo),
    expiryDate: dayOf(l.expiryDate),
    batchStatus: str(l.batchStatus),
    qty: num(l.qty),
    available: numOrNull(l.available),
    reason: str(l.reason) as ReturnReason,
    note: strOrNull(l.note),
    rate: numOrNull(l.rate),
    gstRate: num(l.gstRate),
    value: numOrNull(l.value),
  })),
  createdBy: strOrNull(r.createdBy),
  dispatchedBy: strOrNull(r.dispatchedBy),
  creditedBy: strOrNull(r.creditedBy),
  closedBy: strOrNull(r.closedBy),
  cancelledBy: strOrNull(r.cancelledBy),
})

/** Filters: status, supplier (code), reason, from, to; sort createdAt|dispatchedAt|total. */
function listSupplierReturnsAt(b: StoreApiBase, params: ListParams): Promise<CountedPage<SupplierReturnSummary>> {
  return listWithCounts(`${b}/supplier-returns`, params, toReturnSummary)
}

async function getSupplierReturnAt(b: StoreApiBase, code: string): Promise<SupplierReturn> {
  return toReturn(await api.get<Raw>(`${b}/supplier-returns/${enc(code)}`))
}

export interface ReturnLineInput {
  batchId: string
  qty: number
  reason: ReturnReason
  note?: string | null
}
export interface ReturnInput {
  supplierCode: string
  notes?: string | null
  lines: ReturnLineInput[]
}

const returnBody = (input: ReturnInput, edit: boolean) => ({
  supplierCode: input.supplierCode,
  ...(input.notes?.trim() ? { notes: input.notes.trim().slice(0, 500) } : edit ? { notes: null } : {}),
  lines: input.lines.map((l) => ({ batchId: Number(l.batchId), qty: l.qty, reason: l.reason, ...(l.note?.trim() ? { note: l.note.trim().slice(0, 255) } : {}) })),
})

/** A draft (no stock moves until it is dispatched). */
async function createSupplierReturnAt(b: StoreApiBase, input: ReturnInput): Promise<SupplierReturn> {
  return toReturn(await api.post<Raw>(`${b}/supplier-returns`, returnBody(input, false)))
}

async function updateSupplierReturnAt(b: StoreApiBase, code: string, input: ReturnInput): Promise<SupplierReturn> {
  return toReturn(await api.patch<Raw>(`${b}/supplier-returns/${enc(code)}`, returnBody(input, true)))
}

export interface FromBatchesResult {
  created: { code: string; supplier: { code: string; name: string } | null; lines: number; packs: number }[]
  skipped: { batchId: string; batchNo: string; reason: string }[]
}

const toFromBatches = (r: Raw): FromBatchesResult => ({
  created: arr(r.created).map((c) => {
    const s = c.supplier ? obj(c.supplier) : null
    return { code: str(c.code), supplier: s ? { code: str(s.code), name: str(s.name) } : null, lines: num(Array.isArray(c.lines) ? (c.lines as unknown[]).length : c.lines), packs: num(c.packs) }
  }),
  skipped: arr(r.skipped).map((x) => ({ batchId: str(x.batchId), batchNo: str(x.batchNo), reason: str(x.reason) })),
})

/** The expiry report's "Return to supplier": one draft per supplier the batches were last received from (all their free packs). */
async function returnsFromBatchesAt(b: StoreApiBase, batchIds: string[], reason: ReturnReason, supplierCode?: string): Promise<FromBatchesResult> {
  return toFromBatches(await api.post<Raw>(`${b}/supplier-returns/from-batches`, { batchIds: batchIds.map(Number), reason, ...(supplierCode ? { supplierCode } : {}) }))
}

async function cancelSupplierReturnAt(b: StoreApiBase, code: string, reason: string): Promise<SupplierReturn> {
  return toReturn(await api.post<Raw>(`${b}/supplier-returns/${enc(code)}/cancel`, { reason: reason.trim().slice(0, 255) }))
}

/** Stock leaves (supplier_return movements); the debit note number is issued and values freeze at landed cost. */
async function dispatchSupplierReturnAt(b: StoreApiBase, code: string, dispatchNote?: string): Promise<SupplierReturn> {
  return toReturn(await api.post<Raw>(`${b}/supplier-returns/${enc(code)}/dispatch`, dispatchNote?.trim() ? { dispatchNote: dispatchNote.trim().slice(0, 255) } : {}))
}

async function creditSupplierReturnAt(b: StoreApiBase, code: string, input: { creditNoteNo: string; creditNoteDate: string; amount: number }): Promise<SupplierReturn> {
  return toReturn(await api.post<Raw>(`${b}/supplier-returns/${enc(code)}/credit`, { creditNoteNo: input.creditNoteNo.trim(), creditNoteDate: input.creditNoteDate, amount: Math.round(input.amount * 100) / 100 }))
}

/** Dispatched → closed: no credit is coming. */
async function closeSupplierReturnAt(b: StoreApiBase, code: string, reason: string): Promise<SupplierReturn> {
  return toReturn(await api.post<Raw>(`${b}/supplier-returns/${enc(code)}/close`, { reason: reason.trim().slice(0, 255) }))
}

/** The debit note (DEBIT NOTE (DRAFT) before dispatch); purchasing.view + inventory.costs. */
function supplierReturnPdfAt(b: StoreApiBase, code: string) {
  return api.file(`${b}/supplier-returns/${enc(code)}/pdf`)
}

/* ---------------------------------------------------------------- stock counts */

export const COUNT_STATUSES = ['counting', 'submitted', 'approved', 'cancelled'] as const
export type CountStatus = (typeof COUNT_STATUSES)[number]
export const COUNT_STATUS_LABEL: Record<CountStatus, string> = { counting: 'Counting', submitted: 'Awaiting approval', approved: 'Approved', cancelled: 'Cancelled' }
export const COUNT_TONE = { counting: 'info', submitted: 'pending', approved: 'success', cancelled: 'neutral' } as const

export type CountScope = 'all' | 'rack' | 'category' | 'medicines'
export const COUNT_SCOPE_LABEL: Record<CountScope, string> = { all: 'Whole store', rack: 'Rack', category: 'Category', medicines: 'Chosen medicines' }

export interface StockCountSummary {
  code: string
  status: CountStatus
  scope: CountScope
  scopeFilter: { rack: string | null; categoryId: number | null; medicineCount: number | null }
  note: string | null
  lineCount: number
  countedLines: number
  /** Null while counting is blind for this person. */
  varianceLines: number | null
  result: { packsIn: number; packsOut: number; varianceValue: number | null } | null
  createdBy: string | null
  submittedAt: string | null
  approvedAt: string | null
  approvalNote: string | null
  cancelledAt: string | null
  cancelReason: string | null
  createdAt: string | null
}

export interface StockCountLine {
  id: string
  batchId: string
  medicineCode: string
  name: string
  pack: string
  batchNo: string
  expiryDate: string | null
  rackLocation: string | null
  batchStatus: string
  /** Null while blind. */
  expectedQty: number | null
  countedQty: number | null
  variance: number | null
  /** Approvers, open counts: stock now (moved since the start if it differs). */
  onHandNow: number | null
  reservedNow: number | null
  varianceValue: number | null
  note: string | null
  countedBy: string | null
  countedAt: string | null
}

export interface StockCount extends StockCountSummary {
  showsExpected: boolean
  lines: StockCountLine[]
  submittedBy: string | null
  approvedBy: string | null
  cancelledBy: string | null
}

const toCountSummary = (r: Raw): StockCountSummary => {
  const f = obj(r.scopeFilter)
  const res = r.result ? obj(r.result) : null
  const lines = arr(r.lines)
  return {
    code: str(r.code),
    status: (str(r.status) || 'counting') as CountStatus,
    scope: (str(r.scope) || 'all') as CountScope,
    scopeFilter: { rack: strOrNull(f.rack), categoryId: numOrNull(f.categoryId), medicineCount: numOrNull(f.medicineCount) },
    note: strOrNull(r.note),
    lineCount: num(r.lineCount, lines.length),
    countedLines: num(r.countedLines, lines.filter((l) => l.countedQty !== null && l.countedQty !== undefined).length),
    varianceLines: r.varianceLines === undefined ? null : numOrNull(r.varianceLines),
    result: res ? { packsIn: num(res.packsIn), packsOut: num(res.packsOut), varianceValue: numOrNull(res.varianceValue) } : null,
    createdBy: strOrNull(r.createdBy),
    submittedAt: strOrNull(r.submittedAt),
    approvedAt: strOrNull(r.approvedAt),
    approvalNote: strOrNull(r.approvalNote),
    cancelledAt: strOrNull(r.cancelledAt),
    cancelReason: strOrNull(r.cancelReason),
    createdAt: strOrNull(r.createdAt),
  }
}

const toCount = (r: Raw): StockCount => ({
  ...toCountSummary(r),
  showsExpected: Boolean(r.showsExpected),
  lines: arr(r.lines).map((l) => ({
    id: str(l.id),
    batchId: str(l.batchId),
    medicineCode: str(l.medicineCode),
    name: str(l.name),
    pack: str(l.pack),
    batchNo: str(l.batchNo),
    expiryDate: dayOf(l.expiryDate),
    rackLocation: strOrNull(l.rackLocation),
    batchStatus: str(l.batchStatus),
    expectedQty: numOrNull(l.expectedQty),
    countedQty: numOrNull(l.countedQty),
    variance: numOrNull(l.variance),
    onHandNow: numOrNull(l.onHandNow),
    reservedNow: numOrNull(l.reservedNow),
    varianceValue: numOrNull(l.varianceValue),
    note: strOrNull(l.note),
    countedBy: strOrNull(l.countedBy),
    countedAt: strOrNull(l.countedAt),
  })),
  submittedBy: strOrNull(r.submittedBy),
  approvedBy: strOrNull(r.approvedBy),
  cancelledBy: strOrNull(r.cancelledBy),
})

function listStockCountsAt(b: StoreApiBase, params: ListParams): Promise<CountedPage<StockCountSummary>> {
  return listWithCounts(`${b}/stock-counts`, params, toCountSummary)
}

async function getStockCountAt(b: StoreApiBase, code: string): Promise<StockCount> {
  return toCount(await api.get<Raw>(`${b}/stock-counts/${enc(code)}`))
}

export type CountStart = { scope: 'all'; note?: string } | { scope: 'rack'; rack: string; note?: string } | { scope: 'category'; categoryId: number; note?: string } | { scope: 'medicines'; medicineCodes: string[]; note?: string }

/** Freezes each batch's on hand as the expected quantity; 409 if a batch is already in another open count. */
async function startStockCountAt(b: StoreApiBase, input: CountStart): Promise<StockCount> {
  const note = input.note?.trim() ? { note: input.note.trim().slice(0, 500) } : {}
  return toCount(await api.post<Raw>(`${b}/stock-counts`, { ...input, ...note }))
}

/** Saves counted quantities while counting (re-entering replaces). */
async function enterCountsAt(b: StoreApiBase, code: string, entries: { lineId: string; countedQty: number; note?: string | null }[]): Promise<StockCount> {
  return toCount(await api.put<Raw>(`${b}/stock-counts/${enc(code)}/counts`, { entries: entries.map((e) => ({ lineId: Number(e.lineId), countedQty: e.countedQty, ...(e.note !== undefined ? { note: e.note?.trim() ? e.note.trim().slice(0, 255) : null } : {}) })) }))
}

async function submitStockCountAt(b: StoreApiBase, code: string): Promise<StockCount> {
  return toCount(await api.post<Raw>(`${b}/stock-counts/${enc(code)}/submit`))
}

/** Send back: submitted → counting. */
async function reopenStockCountAt(b: StoreApiBase, code: string, reason: string): Promise<StockCount> {
  return toCount(await api.post<Raw>(`${b}/stock-counts/${enc(code)}/reopen`, { reason: reason.trim().slice(0, 255) }))
}

/** Posts each variance as a count_correction movement. */
async function approveStockCountAt(b: StoreApiBase, code: string, note?: string): Promise<StockCount> {
  return toCount(await api.post<Raw>(`${b}/stock-counts/${enc(code)}/approve`, note?.trim() ? { note: note.trim().slice(0, 255) } : {}))
}

async function cancelStockCountAt(b: StoreApiBase, code: string, reason: string): Promise<StockCount> {
  return toCount(await api.post<Raw>(`${b}/stock-counts/${enc(code)}/cancel`, { reason: reason.trim().slice(0, 255) }))
}

/* ---------------------------------------------------------------- recalls */

export type RecallSeverity = 'class_i' | 'class_ii' | 'class_iii'
export const SEVERITY_TONE = { class_i: 'danger', class_ii: 'pending', class_iii: 'info' } as const
export const SEVERITY_SHORT: Record<RecallSeverity, string> = { class_i: 'Class I', class_ii: 'Class II', class_iii: 'Class III' }

export interface RecallProgress {
  pharmacies: number
  acknowledged: number
  batches: number
  qtyAtRecall: number
  qtyOnHand: number
  qtyReturned: number
  ordersFlagged: number
}

export interface RecallSummary {
  code: string
  status: 'active' | 'closed'
  medicine: { code: string; name: string }
  batchNumbers: string[]
  reason: string
  severity: RecallSeverity
  severityLabel: string
  reference: string | null
  /** `pharmacy`: a store recalled its own stock; `kdc`: KDC+ recalled it everywhere. */
  issuer: 'pharmacy' | 'kdc'
  /** This store issued it (it can close it). */
  issuedHere: boolean
  acknowledged: boolean
  acknowledgedAt: string | null
  progress: RecallProgress
  createdAt: string | null
  closedAt: string | null
  closeNote: string | null
}

export interface RecallBatch {
  batchId: string
  batchNo: string
  expiryDate: string | null
  status: string
  previousStatus: string | null
  qtyAtRecall: number
  reservedAtRecall: number
  qtyOnHand: number
  qtyReserved: number
  returnable: number
  qtyReturned: number
}

export type RecallOutcome = 'moved' | 'short' | 'in_transit'
export interface RecallOrder {
  code: string
  status: string
  statusAtRecall: string
  outcome: RecallOutcome
  qty: number
  movedQty: number
  stillOnRecalledBatch: number
  needsRepick: boolean
}

export interface Recall extends RecallSummary {
  acknowledgedBy: string | null
  ackNote: string | null
  batches: RecallBatch[]
  orders: RecallOrder[]
}

const toProgress = (v: unknown): RecallProgress => {
  const p = obj(v)
  return { pharmacies: num(p.pharmacies), acknowledged: num(p.acknowledged), batches: num(p.batches), qtyAtRecall: num(p.qtyAtRecall), qtyOnHand: num(p.qtyOnHand), qtyReturned: num(p.qtyReturned), ordersFlagged: num(p.ordersFlagged) }
}

const toRecallSummary = (r: Raw): RecallSummary => {
  const m = obj(r.medicine)
  return {
    code: str(r.code),
    status: str(r.status) === 'closed' ? 'closed' : 'active',
    medicine: { code: str(m.code), name: str(m.name) },
    batchNumbers: Array.isArray(r.batchNumbers) ? (r.batchNumbers as unknown[]).map(str) : [],
    reason: str(r.reason),
    severity: (str(r.severity) || 'class_ii') as RecallSeverity,
    severityLabel: str(r.severityLabel),
    reference: strOrNull(r.reference),
    issuer: str(r.issuer) === 'pharmacy' ? 'pharmacy' : 'kdc',
    issuedHere: Boolean(r.issuedHere),
    acknowledged: Boolean(r.acknowledged),
    acknowledgedAt: strOrNull(r.acknowledgedAt),
    progress: toProgress(r.progress),
    createdAt: strOrNull(r.createdAt),
    closedAt: strOrNull(r.closedAt),
    closeNote: strOrNull(r.closeNote),
  }
}

const toRecall = (r: Raw): Recall => ({
  ...toRecallSummary(r),
  acknowledgedBy: strOrNull(r.acknowledgedBy),
  ackNote: strOrNull(r.ackNote),
  batches: arr(r.batches).map((b) => ({ batchId: str(b.batchId), batchNo: str(b.batchNo), expiryDate: dayOf(b.expiryDate), status: str(b.status), previousStatus: strOrNull(b.previousStatus), qtyAtRecall: num(b.qtyAtRecall), reservedAtRecall: num(b.reservedAtRecall), qtyOnHand: num(b.qtyOnHand), qtyReserved: num(b.qtyReserved), returnable: num(b.returnable), qtyReturned: num(b.qtyReturned) })),
  orders: arr(r.orders).map((o) => ({ code: str(o.code), status: str(o.status), statusAtRecall: str(o.statusAtRecall), outcome: (str(o.outcome) || 'moved') as RecallOutcome, qty: num(o.qty), movedQty: num(o.movedQty), stillOnRecalledBatch: num(o.stillOnRecalledBatch), needsRepick: Boolean(o.needsRepick) })),
})

/** Filters: status (active|closed), pending ('true': not acknowledged yet). `pending` is the store's unacknowledged count. */
async function listRecallsAt(b: StoreApiBase, params: ListParams): Promise<Paged<RecallSummary> & { pending: number }> {
  const r = await api.get<Raw>(`${b}/recalls`, listQuery(params))
  return { ...pageOf(r, toRecallSummary), pending: num(r.pending) }
}

async function getRecallAt(b: StoreApiBase, code: string): Promise<Recall> {
  return toRecall(await api.get<Raw>(`${b}/recalls/${enc(code)}`))
}

async function acknowledgeRecallAt(b: StoreApiBase, code: string, note?: string): Promise<Recall> {
  return toRecall(await api.post<Raw>(`${b}/recalls/${enc(code)}/acknowledge`, note?.trim() ? { note: note.trim().slice(0, 255) } : {}))
}

export interface RecallInput {
  medicineCode: string
  batchNumbers: string[]
  reason: string
  severity: RecallSeverity
  reference?: string
}
export interface RecallIssued {
  pharmacies: number
  batches: number
  packs: number
  orders: number
}

/** POST {base}/recalls: the store recalls batches of its own stock (inventory.approve; the KDC+ Store: pharmacy.approve). */
async function issueRecallAt(b: StoreApiBase, input: RecallInput): Promise<Recall & { issued: RecallIssued }> {
  const r = await api.post<Raw>(`${b}/recalls`, { ...input, reference: input.reference?.trim() || undefined })
  const i = obj(r.issued)
  return { ...toRecall(r), issued: { pharmacies: num(i.pharmacies), batches: num(i.batches), packs: num(i.packs), orders: num(i.orders) } }
}

/** POST {base}/recalls/:code/close: only a recall this store issued; the batches stay recalled. */
async function closeRecallAt(b: StoreApiBase, code: string, note?: string): Promise<Recall> {
  return toRecall(await api.post<Raw>(`${b}/recalls/${enc(code)}/close`, note?.trim() ? { note: note.trim().slice(0, 255) } : {}))
}

/** Draft supplier returns (reason recall, linked to the recall) for this store's recalled batches. */
async function returnRecalledAt(b: StoreApiBase, code: string, supplierCode?: string): Promise<FromBatchesResult> {
  return toFromBatches(await api.post<Raw>(`${b}/recalls/${enc(code)}/return`, supplierCode ? { supplierCode } : {}))
}

/* ---------------------------------------------------------------- CSV reports */

export type ReportQuery = Record<string, string | undefined>

/** One row per PO (money columns with inventory.costs); takes the purchase-order list filters. */
function purchaseOrdersCsvAt(b: StoreApiBase, query: ReportQuery) {
  return api.file(`${b}/reports/purchase-orders`, query)
}

/** One row per supplier-return line; takes the supplier-return list filters. */
function supplierReturnsCsvAt(b: StoreApiBase, query: ReportQuery) {
  return api.file(`${b}/reports/supplier-returns`, query)
}

/* ---------------------------------------------------------------- bound to a store */

/**
 * These calls for one store: a partner's own (`/pharmacy-portal`) or the KDC+ Store
 * (`/admin/store`, the same routes with admin permissions: view → pharmacy.view,
 * edit → pharmacy.edit, approve and money → pharmacy.approve; no CSV reports).
 * Screens take the bound set from `useStoreScope().stock`.
 */
export function stockControlApi(b: StoreApiBase) {
  return {
    listSupplierReturns: (params: ListParams) => listSupplierReturnsAt(b, params),
    getSupplierReturn: (code: string) => getSupplierReturnAt(b, code),
    createSupplierReturn: (input: ReturnInput) => createSupplierReturnAt(b, input),
    updateSupplierReturn: (code: string, input: ReturnInput) => updateSupplierReturnAt(b, code, input),
    returnsFromBatches: (batchIds: string[], reason: ReturnReason, supplierCode?: string) => returnsFromBatchesAt(b, batchIds, reason, supplierCode),
    cancelSupplierReturn: (code: string, reason: string) => cancelSupplierReturnAt(b, code, reason),
    dispatchSupplierReturn: (code: string, dispatchNote?: string) => dispatchSupplierReturnAt(b, code, dispatchNote),
    creditSupplierReturn: (code: string, input: { creditNoteNo: string; creditNoteDate: string; amount: number }) => creditSupplierReturnAt(b, code, input),
    closeSupplierReturn: (code: string, reason: string) => closeSupplierReturnAt(b, code, reason),
    supplierReturnPdf: (code: string) => supplierReturnPdfAt(b, code),
    listStockCounts: (params: ListParams) => listStockCountsAt(b, params),
    getStockCount: (code: string) => getStockCountAt(b, code),
    startStockCount: (input: CountStart) => startStockCountAt(b, input),
    enterCounts: (code: string, entries: { lineId: string; countedQty: number; note?: string | null }[]) => enterCountsAt(b, code, entries),
    submitStockCount: (code: string) => submitStockCountAt(b, code),
    reopenStockCount: (code: string, reason: string) => reopenStockCountAt(b, code, reason),
    approveStockCount: (code: string, note?: string) => approveStockCountAt(b, code, note),
    cancelStockCount: (code: string, reason: string) => cancelStockCountAt(b, code, reason),
    listRecalls: (params: ListParams) => listRecallsAt(b, params),
    getRecall: (code: string) => getRecallAt(b, code),
    acknowledgeRecall: (code: string, note?: string) => acknowledgeRecallAt(b, code, note),
    issueRecall: (input: RecallInput) => issueRecallAt(b, input),
    closeRecall: (code: string, note?: string) => closeRecallAt(b, code, note),
    returnRecalled: (code: string, supplierCode?: string) => returnRecalledAt(b, code, supplierCode),
    purchaseOrdersCsv: (query: ReportQuery) => purchaseOrdersCsvAt(b, query),
    supplierReturnsCsv: (query: ReportQuery) => supplierReturnsCsvAt(b, query),
  }
}
export type StockControlApi = ReturnType<typeof stockControlApi>

/** The Partner portal's calls, as before. */
const PORTAL = stockControlApi('/pharmacy-portal')
export const { listSupplierReturns, getSupplierReturn, createSupplierReturn, updateSupplierReturn, returnsFromBatches, cancelSupplierReturn, dispatchSupplierReturn, creditSupplierReturn, closeSupplierReturn, supplierReturnPdf, listStockCounts, getStockCount, startStockCount, enterCounts, submitStockCount, reopenStockCount, approveStockCount, cancelStockCount, listRecalls, getRecall, acknowledgeRecall, returnRecalled, purchaseOrdersCsv, supplierReturnsCsv } = PORTAL
