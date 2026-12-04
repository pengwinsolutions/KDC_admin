/**
 * Wave 5 (docs/pharmacy-wave5-api.md): post-delivery returns and credit notes, settlements
 * to partner pharmacies, GST registers and the KPI comparison. Money is integer paise.
 */

export type ReturnStatus = 'requested' | 'approved' | 'rejected' | 'received' | 'refunded' | 'cancelled'
export type ReturnReason = 'damaged' | 'expired' | 'wrong_item' | 'not_as_described' | 'other'
export type ReturnDisposition = 'restock' | 'write_off'

export const RETURN_REASON_LABEL: Record<ReturnReason, string> = { damaged: 'Damaged', expired: 'Expired', wrong_item: 'Wrong item', not_as_described: 'Not as described', other: 'Other' }
export const RETURN_STATUS_LABEL: Record<ReturnStatus, string> = { requested: 'Requested', approved: 'Approved', rejected: 'Rejected', received: 'Received', refunded: 'Refunded', cancelled: 'Cancelled' }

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
  taxablePaise?: number
  cgstPaise?: number
  sgstPaise?: number
  igstPaise?: number
  taxPaise?: number
  totalPaise: number
  lines?: CreditNoteLine[]
  amountInWords?: string
}

export interface PharmacyReturn {
  code: string
  orderCode: string
  pharmacy: { code: string; name: string }
  /** userId (the patient's account id, which /patients/[id] takes) only once the API sends it. */
  patient?: { code: string; name: string; userId?: number }
  source: 'patient' | 'admin'
  reason: ReturnReason
  reasonLabel: string
  note: string | null
  status: ReturnStatus
  paymentMethod: 'cod' | 'online' | string
  lines: { id: number; orderItemId: number; name: string; batchNo: string | null; qty: number; receivedQty: number | null; disposition: ReturnDisposition | null; note?: string | null }[]
  photoFileIds: number[]
  decision: { at: string; note: string | null } | null
  receivedAt: string | null
  creditNote: CreditNote | null
  refund: { amountPaise: number; method: 'online' | 'cash'; paidBy?: 'kdc' | 'pharmacy' | null; reference?: string | null; at: string } | null
  createdAt: string
}

export interface ReturnsPage {
  rows: PharmacyReturn[]
  total: number
  page: number
  pageSize: number
  counts: { requested: number; approved: number; received: number }
}

export interface AdminReturnInput {
  reason: ReturnReason
  note?: string
  lines: { orderItemId: number; qty: number }[]
  photoFileIds?: number[]
  overrideWindow?: boolean
}

export interface ReceiveLineInput {
  lineId: number
  receivedQty: number
  disposition: ReturnDisposition
  note?: string
}

// ------------------------------------------------------------------ settlements

export type SettlementStatus = 'draft' | 'approved' | 'paid' | 'void'

/** Open settlements of one status, across every page; amounts unsigned per direction, `netPaise` signed. */
export interface SettlementBucket {
  count: number
  netPaise: number
  toPharmacy: { count: number; paise: number }
  toKdc: { count: number; paise: number }
}
/** GET /admin/pharmacy-settlements/summary (and the portal's, without drafts). */
export interface SettlementOpenSummary {
  drafts?: SettlementBucket
  approved: SettlementBucket
  latest: Settlement | null
  lastPaid: Settlement | null
}
export type SettlementCycle = 'weekly' | 'monthly'
export type SettlementDirection = 'to_pharmacy' | 'to_kdc' | 'none'
export type Collector = 'kdc_online' | 'kdc_fleet' | 'pharmacy_rider'

export const SETTLEMENT_STATUS_LABEL: Record<SettlementStatus, string> = { draft: 'Draft', approved: 'Approved', paid: 'Paid', void: 'Void' }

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
  cycle: SettlementCycle
  periodStart: string
  periodEnd: string
  status: SettlementStatus
  direction: SettlementDirection
  netPayablePaise: number
  totals: SettlementTotals
  rates: { gstOnFeesBp: number; tcsBp: number; tdsBp: number; fleetDeliveryCharge: boolean }
  approvedAt: string | null
  paidAt: string | null
  utr: string | null
  paymentNote: string | null
  /** Admin ids; null createdBy = drafted by the system sweep. */
  createdBy: number | null
  approvedBy: number | null
  paidBy: number | null
  voidReason: string | null
  createdAt: string
  lines?: SettlementLine[]
}

export interface GenerateResult {
  built: string[]
  existing: string[]
}

export interface FinanceProfile {
  pharmacyCode: string
  settlementCycle: SettlementCycle | null
  effectiveCycle: SettlementCycle
  tdsExempt: boolean
  tcsExempt: boolean
}

// ------------------------------------------------------------------ GST registers

export type GstView = 'documents' | 'hsn' | 'rate'

interface TaxSplit {
  taxablePaise: number
  cgstPaise: number
  sgstPaise: number
  igstPaise: number
}

export interface GstSales {
  pharmacy: { code: string; name: string; gstin: string | null }
  month: string
  documents: (TaxSplit & { type: 'invoice' | 'credit_note'; number: string; date: string; orderCode: string; against: string | null; placeOfSupply: string | null; supply: 'intra' | 'inter'; totalPaise: number })[]
  byHsn: (TaxSplit & { hsnCode: string | null; gstRate: number; qty: number })[]
  byRate: (TaxSplit & { placeOfSupply: string | null; supply: 'intra' | 'inter'; gstRate: number })[]
  totals: { invoices: number; creditNotes: number; invoiceValuePaise: number; creditNoteValuePaise: number; taxablePaise: number; cgstPaise: number; sgstPaise: number; igstPaise: number; netValuePaise: number }
}

export interface GstPurchases {
  pharmacy: { code: string; name: string; gstin: string | null; state?: string | null }
  month: string
  documents: (TaxSplit & { receiptCode: string; postedOn: string; purchaseOrderCode: string | null; supplierName: string | null; supplierGstin: string | null; supplierState: string | null; supplierInvoiceNo: string | null; supplierInvoiceDate: string | null; supply: 'intra' | 'inter'; itcEligible: boolean; totalPaise: number })[]
  byHsn: (TaxSplit & { hsnCode: string | null; gstRate: number; qty: number })[]
  byRate: (TaxSplit & { gstRate: number })[]
  totals: { receipts: number; taxablePaise: number; cgstPaise: number; sgstPaise: number; igstPaise: number; totalPaise: number; itcPaise: number }
}

// ------------------------------------------------------------------ KPIs

export interface PharmacyKpis {
  pharmacy: { code: string; name: string; city: string | null }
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
  stock: { units: number; valueAtMrpPaise: number; valueAtCostPaise?: number }
}

export interface KpiComparison {
  from: string
  to: string
  rows: PharmacyKpis[]
}

// ------------------------------------------------------------------ settings

export interface PharmacyMoneySettings {
  returnWindowDays: number
  changeExpiryMinutes: number
  settlementCycle: SettlementCycle
  gstOnFeesPercent: number
  tcsPercent: number
  tdsPercent: number
  fleetDeliveryCharge: boolean
}
