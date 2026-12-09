// Counter billing (POS) for walk-in customers: {base}/pos/… in the Partner portal and the
// KDC+ Store. Live only.
import { api } from '@/lib/api/http'
import type { Paged } from '@/types'
import type { StoreApiBase } from './inventory'

export type PaymentMode = 'cash' | 'upi' | 'card' | 'other'
export const PAYMENT_LABEL: Record<PaymentMode, string> = { cash: 'Cash', upi: 'UPI', card: 'Card', other: 'Other' }

export interface PosBatch {
  id: number
  batchNo: string
  expiryDate: string
  mrp: number
  available: number
  rack: string | null
  /** Selling price from this batch: the catalogue price, never above its MRP. */
  price: number
}

export interface PosMedicine {
  code: string
  name: string
  pack: string
  generic: string
  strength: string | null
  price: number
  mrp: number
  gstRate: number
  hsnCode: string | null
  schedule: string | null
  rxRequired: boolean
  available: number
  batches: PosBatch[]
}

export interface SaleInput {
  lines: { medicineCode: string; qty: number; batchId?: number }[]
  customerName?: string
  customerPhone?: string
  customerAddress?: string
  prescriberName?: string
  prescriberRegNo?: string
  rxDate?: string
  discount?: number
  paymentMode: PaymentMode
  tendered?: number
  paymentRef?: string
  note?: string
}

export interface SaleLine {
  medicineName: string
  pack: string
  schedule: string | null
  rxRequired: boolean
  batchNo: string
  expiryDate: string
  mrp: number
  unitPrice: number
  qty: number
  amount: number
  discount: number
  taxable: number
  gstRate: number
  cgst: number
  sgst: number
  hsnCode: string | null
}

export interface SaleHead {
  code: string
  invoiceNumber: string
  status: 'completed' | 'voided'
  customer: { name: string | null; phone: string | null; address?: string | null }
  total: number
  discount: number
  gst: number
  paymentMode: PaymentMode
  createdAt: string
  items?: number
  packs?: number
}

export interface Sale extends SaleHead {
  prescriber: { name: string; regNo: string | null; rxDate: string | null } | null
  pharmacist: { name: string; regNo: string | null } | null
  subtotal: number
  taxable: number
  tendered: number | null
  changeDue: number | null
  paymentRef: string | null
  note: string | null
  soldBy: string | null
  voided: { at: string; reason: string | null } | null
  lines: SaleLine[]
}

export interface DaySummary {
  date: string
  bills: number
  total: number
  gst: number
  discount: number
  byMode: { mode: PaymentMode; bills: number; amount: number }[]
  voided: number
}

export function posApi(base: StoreApiBase) {
  return {
    search: (q: string) => api.get<{ rows: PosMedicine[] }>(`${base}/pos/medicines`, { q }).then((r) => r.rows),
    /** `key`: one per bill attempt, so a retry after a dropped connection can't bill twice. */
    sell: (input: SaleInput, key: string) => api.post<Sale>(`${base}/pos/sales`, input, { 'Idempotency-Key': key }),
    list: (q: { page?: number; limit?: number; date?: string; status?: string; q?: string }) => api.get<Paged<SaleHead>>(`${base}/pos/sales`, q),
    get: (code: string) => api.get<Sale>(`${base}/pos/sales/${encodeURIComponent(code)}`),
    summary: (date?: string) => api.get<DaySummary>(`${base}/pos/summary`, date ? { date } : {}),
    void: (code: string, reason: string) => api.post<Sale>(`${base}/pos/sales/${encodeURIComponent(code)}/void`, { reason }),
    invoicePath: (code: string) => `${base}/pos/sales/${encodeURIComponent(code)}/invoice.pdf`,
  }
}
export type PosApi = ReturnType<typeof posApi>

export const PORTAL_POS = posApi('/pharmacy-portal')
export const STORE_POS = posApi('/admin/store')
