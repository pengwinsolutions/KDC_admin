/**
 * Pharmacy Wave 5 money read-outs in the Partner portal (docs/pharmacy-wave5-api.md):
 * settlement statements (finance.view; approved and paid only), monthly GST registers
 * (reports.view, CSV with reports.export; purchases also need inventory.costs) and the
 * dashboard KPIs (dashboard.view; stock at cost with inventory.costs).
 * Money is integer paise throughout.
 */
import { api, saveBlob } from '@/lib/api/http'
import type { ListParams, Paged } from '@/types'

const BASE = '/pharmacy-portal'
const enc = encodeURIComponent

/* ---------------------------------------------------------------- settlements */

export type SettlementStatus = 'draft' | 'approved' | 'paid' | 'void'
export const SETTLEMENT_LABEL: Record<SettlementStatus, string> = { draft: 'Draft', approved: 'Approved', paid: 'Paid', void: 'Void' }
export const SETTLEMENT_TONE = { draft: 'neutral', approved: 'info', paid: 'success', void: 'neutral' } as const

export interface SettlementTotals {
  orders: number
  creditNotes: number
  salesPaise: number
  onlinePaise: number
  codFleetPaise: number
  codPharmacyPaise: number
  commissionPaise: number
  commissionReversedPaise: number
  fleetFeePaise: number
  gstOnFeesPaise: number
  taxablePaise: number
  tcsPaise: number
  tdsPaise: number
  creditNotesPaise: number
  cashRefundsByPharmacyPaise: number
  entitlementPaise: number
  heldByPharmacyPaise: number
  netPayablePaise: number
}

export type Collector = 'kdc_online' | 'kdc_fleet' | 'pharmacy_rider'
export const COLLECTOR_LABEL: Record<Collector, string> = { kdc_online: 'Online (KDC+)', kdc_fleet: 'Cash, KDC+ agent', pharmacy_rider: 'Cash, your rider' }

export interface SettlementLine {
  kind: 'order' | 'credit_note'
  orderCode: string
  reference: string | null
  at: string
  paymentMethod: string | null
  collector: Collector | null
  amountPaise: number
  commissionPaise: number
  fleetFeePaise: number
  taxablePaise: number
  heldByPharmacyPaise: number
  carriedOver: boolean
}

export interface Settlement {
  code: string
  pharmacy: { code: string; name: string }
  cycle: 'weekly' | 'monthly'
  periodStart: string
  periodEnd: string
  status: SettlementStatus
  direction: 'to_pharmacy' | 'to_kdc' | 'none'
  netPayablePaise: number
  totals: SettlementTotals
  rates: { gstOnFeesBp: number; tcsBp: number; tdsBp: number; fleetDeliveryCharge: boolean }
  approvedAt: string | null
  paidAt: string | null
  utr: string | null
  paymentNote: string | null
  lines?: SettlementLine[]
}

const listQ = (p: ListParams) => ({ q: p.q?.trim().slice(0, 100) || undefined, status: p.filters?.status || undefined, page: p.page, limit: Math.min(p.pageSize, 100) })

export const listSettlements = (params: ListParams) => api.get<Paged<Settlement>>(`${BASE}/settlements`, listQ(params))
export const getSettlement = (code: string) => api.get<Settlement>(`${BASE}/settlements/${enc(code)}`)

/** Totals across every page: approved but not yet paid (signed net), the latest statement and the last payout. */
export interface SettlementSummary {
  approved: { count: number; netPaise: number; toPharmacy: { count: number; paise: number }; toKdc: { count: number; paise: number } }
  latest: Settlement | null
  lastPaid: Settlement | null
}
export const settlementSummary = () => api.get<SettlementSummary>(`${BASE}/settlements/summary`)

export async function downloadStatement(code: string) {
  const { blob, name } = await api.file(`${BASE}/settlements/${enc(code)}/statement.pdf`)
  saveBlob(blob, name ?? `Settlement-${code}.pdf`)
}

/* ---------------------------------------------------------------- GST registers */

export interface GstSplit {
  taxablePaise: number
  cgstPaise: number
  sgstPaise: number
  igstPaise: number
}

export interface GstSalesDoc extends GstSplit {
  type: 'invoice' | 'credit_note'
  /** `cancelled`: a voided counter bill, kept in the series with no value (GSTR-1 table 13). */
  status?: 'issued' | 'cancelled'
  number: string
  date: string
  orderCode: string
  against: string | null
  placeOfSupply: string | null
  supply: 'intra' | 'inter'
  totalPaise: number
}

export interface GstPurchaseDoc extends GstSplit {
  receiptCode: string
  postedOn: string
  purchaseOrderCode: string | null
  supplierName: string
  supplierGstin: string | null
  supplierState: string | null
  supplierInvoiceNo: string | null
  supplierInvoiceDate: string | null
  supply: 'intra' | 'inter'
  itcEligible: boolean
  totalPaise: number
}

export interface GstHsnRow extends GstSplit {
  hsnCode: string | null
  gstRate: number
  qty: number
}

export interface GstRateRow extends GstSplit {
  placeOfSupply?: string | null
  supply?: 'intra' | 'inter'
  gstRate: number
}

export interface GstSales {
  pharmacy: { code: string; name: string; gstin: string | null }
  month: string
  documents: GstSalesDoc[]
  byHsn: GstHsnRow[]
  byRate: GstRateRow[]
  totals: GstSplit & { invoices: number; creditNotes: number; invoiceValuePaise: number; creditNoteValuePaise: number; netValuePaise: number }
}

export interface GstPurchases {
  pharmacy: { code: string; name: string; gstin: string | null; state?: string | null }
  month: string
  documents: GstPurchaseDoc[]
  byHsn: GstHsnRow[]
  byRate: GstRateRow[]
  totals: GstSplit & { receipts: number; totalPaise: number; itcPaise: number }
}

export type GstRegister = 'sales' | 'purchases'
export type GstCsvView = 'documents' | 'hsn' | 'rate'

export const getGstSales = (month: string) => api.get<GstSales>(`${BASE}/reports/gst/sales`, { month })
export const getGstPurchases = (month: string) => api.get<GstPurchases>(`${BASE}/reports/gst/purchases`, { month })

export async function downloadGstCsv(register: GstRegister, month: string, view: GstCsvView) {
  const { blob, name } = await api.file(`${BASE}/reports/gst/${register}.csv`, { month, view })
  saveBlob(blob, name ?? `GST-${register}-${month}-${view}.csv`)
}

/* ---------------------------------------------------------------- KPIs */

export interface PharmacyKpis {
  from: string
  to: string
  orders: { assigned: number; delivered: number; declined: number; cancelledByPharmacy: number; returnedUndelivered: number }
  fillRatePct: number | null
  unitFillRatePct: number | null
  declineRatePct: number | null
  avgAcceptMinutes: number | null
  avgPackMinutes: number | null
  onTimePct: number | null
  returns: { requests: number; orders: number; ratePct: number | null }
  salesPaise: number
  revenuePaise: number
  creditNotesPaise: number
  stock: { units: number; valueAtMrpPaise: number; valueAtCostPaise?: number | null }
  topMedicines: { medicineCode: string; name: string; units: number; revenuePaise: number }[]
}

/** GET /pharmacy-portal/kpis?from=&to= (local dates, inclusive, ≤ 366 days). */
export const getKpis = (from: string, to: string) => api.get<PharmacyKpis>(`${BASE}/kpis`, { from, to })
