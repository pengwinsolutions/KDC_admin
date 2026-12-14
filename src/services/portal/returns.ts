/**
 * Pharmacy Wave 5 in the Partner portal (docs/pharmacy-wave5-api.md): post-delivery
 * returns and their GST credit notes, and substitution / partial-fulfilment proposals
 * on orders before packing.
 *
 * Money is integer paise in every field here (`…Paise`); format with `paise()`.
 * Permissions: returns.view / returns.edit (receive) / returns.approve (approve, reject,
 * refund), billing.view (credit notes), orders.view / orders.approve (changes). The
 * server enforces every one; another pharmacy's record is 404.
 */
import { api, saveBlob } from '@/lib/api/http'
import { listQuery, pagedList } from '@/lib/api/list'
import type { ListParams, Paged } from '@/types'

const BASE = '/pharmacy-portal'
const enc = encodeURIComponent

const inr2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/** Paise as rupees to the paisa: 12345 → "₹123.45" (negative: "−₹123.45"). */
export const paise = (p: number | null | undefined) => (p === null || p === undefined ? '—' : `${p < 0 ? '−' : ''}₹${inr2.format(Math.abs(p) / 100)}`)

/* ---------------------------------------------------------------- returns */

export const CUSTOMER_RETURN_STATUSES = ['requested', 'approved', 'received', 'refunded', 'rejected', 'cancelled'] as const
export type CustomerReturnStatus = (typeof CUSTOMER_RETURN_STATUSES)[number]
export const CUSTOMER_RETURN_LABEL: Record<CustomerReturnStatus, string> = { requested: 'Requested', approved: 'Approved', received: 'Received', refunded: 'Refunded', rejected: 'Rejected', cancelled: 'Withdrawn' }
export const CUSTOMER_RETURN_TONE = { requested: 'pending', approved: 'info', received: 'info', refunded: 'success', rejected: 'danger', cancelled: 'neutral' } as const

export type CustomerReturnReason = 'damaged' | 'expired' | 'wrong_item' | 'not_as_described' | 'other'
export type Disposition = 'restock' | 'write_off'

export interface CreditNoteLine {
  orderItemId: number
  name: string
  hsnCode: string | null
  batchNo: string | null
  qty: number
  gstRate: number
  taxablePaise: number
  cgstPaise: number
  sgstPaise: number
  igstPaise: number
  totalPaise: number
}

export interface CreditNote {
  number: string
  issuedAt: string
  fy?: string
  orderCode?: string
  returnCode?: string
  invoiceNumber?: string | null
  supply?: 'intra' | 'inter'
  placeOfSupply?: string | null
  reason?: string
  taxablePaise: number
  cgstPaise: number
  sgstPaise: number
  igstPaise: number
  taxPaise: number
  totalPaise: number
  lines?: CreditNoteLine[]
  amountInWords?: string
}

export interface CustomerReturnLine {
  id: number
  orderItemId: number
  name: string
  batchNo: string | null
  qty: number
  receivedQty: number | null
  disposition: Disposition | null
}

export interface CustomerReturn {
  code: string
  orderCode: string
  pharmacy: { code: string; name: string }
  patient: { code: string; name: string } | null
  source: 'patient' | 'admin'
  reason: CustomerReturnReason
  reasonLabel: string
  note: string | null
  status: CustomerReturnStatus
  paymentMethod: 'cod' | 'online'
  lines: CustomerReturnLine[]
  photoFileIds: number[]
  decision: { at: string; note: string | null } | null
  receivedAt: string | null
  creditNote: CreditNote | null
  refund: { amountPaise: number; method: 'online' | 'cash'; paidBy: 'kdc' | 'pharmacy' | null; reference: string | null; at: string } | null
  createdAt: string
}

type ReturnsPage = Paged<CustomerReturn> & { counts: Record<string, number> | null }

const n = (v: unknown) => Number(v ?? 0) || 0
const toReturn = (r: CustomerReturn): CustomerReturn => ({
  ...r,
  patient: r.patient ?? null,
  note: r.note ?? null,
  lines: (r.lines ?? []).map((l) => ({ ...l, qty: n(l.qty), receivedQty: l.receivedQty === null || l.receivedQty === undefined ? null : n(l.receivedQty), disposition: l.disposition ?? null, batchNo: l.batchNo ?? null })),
  photoFileIds: r.photoFileIds ?? [],
  decision: r.decision ?? null,
  receivedAt: r.receivedAt ?? null,
  creditNote: r.creditNote ?? null,
  refund: r.refund ?? null,
})

/** GET /pharmacy-portal/returns?status=&q=&page=&limit= (counts: requested, approved, received). */
export async function listReturns(params: ListParams): Promise<ReturnsPage> {
  let counts: Record<string, number> | null = null
  const page = await pagedList(params, async (p) => {
    const r = await api.get<Paged<CustomerReturn> & { counts?: Record<string, number> }>(`${BASE}/returns`, listQuery(p))
    counts ??= r.counts ?? null
    return { ...r, rows: r.rows.map(toReturn) }
  })
  return { ...page, counts }
}

export const getReturn = async (code: string) => toReturn(await api.get<CustomerReturn>(`${BASE}/returns/${enc(code)}`))
export const approveReturn = async (code: string, note?: string) => toReturn(await api.post<CustomerReturn>(`${BASE}/returns/${enc(code)}/approve`, note ? { note } : {}))
export const rejectReturn = async (code: string, note: string) => toReturn(await api.post<CustomerReturn>(`${BASE}/returns/${enc(code)}/reject`, { note }))
/** approved → cancelled {note}: the packs never came back (nothing restocked or refunded). */
export const closeReturnNotReceived = async (code: string, note: string) => toReturn(await api.post<CustomerReturn>(`${BASE}/returns/${enc(code)}/not-received`, { note }))
export const receiveReturn = async (code: string, lines: { lineId: number; receivedQty: number; disposition: Disposition; note?: string }[]) => toReturn(await api.post<CustomerReturn>(`${BASE}/returns/${enc(code)}/receive`, { lines }))
/** Online orders: no body (refunded through the gateway). Cash on delivery: the voucher reference (the pharmacy paid it). */
export const refundReturn = async (code: string, reference?: string) => toReturn(await api.post<CustomerReturn>(`${BASE}/returns/${enc(code)}/refund`, reference ? { reference } : {}))
export const returnPhoto = (code: string, fileId: number) => api.file(`${BASE}/returns/${enc(code)}/photos/${fileId}/content`)

export async function downloadCreditNote(returnCode: string, number?: string) {
  const { blob, name } = await api.file(`${BASE}/returns/${enc(returnCode)}/credit-note.pdf`)
  saveBlob(blob, name ?? `Credit-note-${(number ?? returnCode).replace(/\//g, '-')}.pdf`)
}

/** Opens the credit note PDF in a new tab (opened inside the click so it isn't blocked). */
export async function openCreditNote(returnCode: string) {
  const tab = window.open('', '_blank')
  if (tab) tab.opener = null // the new tab can't reach back into this one
  if (tab) tab.document.body.textContent = 'Preparing the credit note…'
  try {
    const { blob } = await api.file(`${BASE}/returns/${enc(returnCode)}/credit-note.pdf`)
    const url = URL.createObjectURL(blob)
    if (tab && !tab.closed) tab.location.href = url
    else window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    tab?.close()
    throw e
  }
}

/* ---------------------------------------------------------------- credit note register */

export type CreditNoteRow = CreditNote & { orderCode: string; returnCode: string }

const cnQuery = (p: ListParams) => ({ q: p.q?.trim().slice(0, 100) || undefined, from: p.filters?.from || undefined, to: p.filters?.to || undefined, page: p.page, limit: Math.min(p.pageSize, 100) })

/** GET /pharmacy-portal/credit-notes?q=&from=&to= (newest first). Exports page through everything. */
/** GST totals of every credit note matching the filters (not just the page shown). */
export interface CreditNoteTotals { taxablePaise: number; cgstPaise: number; sgstPaise: number; igstPaise: number; taxPaise: number; totalPaise: number }
export type CreditNotesPage = Paged<CreditNoteRow> & { totals?: CreditNoteTotals }
export const listCreditNotes = (params: ListParams): Promise<CreditNotesPage> => pagedList<CreditNoteRow>(params, (p) => api.get<CreditNotesPage>(`${BASE}/credit-notes`, cnQuery(p)))

/* ---------------------------------------------------------------- order changes */

export type ChangeAction = 'substitute' | 'reduce' | 'remove'
export type ChangeStatus = 'proposed' | 'accepted' | 'rejected' | 'expired' | 'withdrawn'

export interface OrderChangeLine {
  orderItemId: number
  action: ChangeAction
  from: { name: string; qty: number; unitPaise: number; amountPaise: number }
  to: { medicineCode: string; name: string; qty: number; unitPaise: number; amountPaise: number } | null
  differencePaise: number
}

export interface OrderChange {
  code: string
  orderCode: string
  status: ChangeStatus
  note: string | null
  lines: OrderChangeLine[]
  oldTotalPaise: number
  newTotalPaise: number
  differencePaise: number
  refundPaise: number
  expiresAt: string
  decidedAt: string | null
  decisionNote: string | null
  createdAt: string
}

export interface ChangeInput {
  lines: { orderItemId: number; action: ChangeAction; medicineCode?: string; qty?: number }[]
  note?: string
}

const rows = <T>(r: T[] | { rows: T[] }) => (Array.isArray(r) ? r : (r?.rows ?? []))

export const listOrderChanges = async (orderCode: string) => rows(await api.get<OrderChange[] | { rows: OrderChange[] }>(`${BASE}/orders/${enc(orderCode)}/changes`))
export const proposeOrderChange = (orderCode: string, input: ChangeInput) => api.post<OrderChange>(`${BASE}/orders/${enc(orderCode)}/changes`, input)
export const withdrawOrderChange = (orderCode: string, changeCode: string) => api.post<OrderChange>(`${BASE}/orders/${enc(orderCode)}/changes/${enc(changeCode)}/withdraw`)
