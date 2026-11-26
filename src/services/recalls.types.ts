/** Batch recalls, issued by KDC+ across every pharmacy (docs/pharmacy-wave4-api.md §4). */

export type RecallStatus = 'active' | 'closed'
export type RecallSeverity = 'class_i' | 'class_ii' | 'class_iii'
export type RecallOrderOutcome = 'moved' | 'short' | 'in_transit'

export const SEVERITY_LABEL: Record<RecallSeverity, string> = { class_i: 'Class I', class_ii: 'Class II', class_iii: 'Class III' }
export const SEVERITY_HINT: Record<RecallSeverity, string> = {
  class_i: 'Serious harm or death is likely',
  class_ii: 'Temporary or reversible harm',
  class_iii: 'Unlikely to cause harm',
}
export const OUTCOME_LABEL: Record<RecallOrderOutcome, string> = { moved: 'Moved to other stock', short: 'Short: re-pick', in_transit: 'Out for delivery' }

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
  status: RecallStatus
  medicine: { code: string; name: string }
  batchNumbers: string[]
  reason: string
  severity: RecallSeverity
  severityLabel: string
  reference: string | null
  progress: RecallProgress
  createdAt: string
  closedAt: string | null
  closeNote: string | null
}

export interface RecallBatch {
  batchId: number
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

export interface RecallOrder {
  code: string
  status: string
  statusAtRecall: string
  outcome: RecallOrderOutcome
  qty: number
  movedQty: number
  stillOnRecalledBatch: number
  needsRepick: boolean
}

export interface RecallPharmacy {
  pharmacy: { code: string; name: string; kind: 'partner' | 'house' | string }
  acknowledged: boolean
  acknowledgedAt: string | null
  acknowledgedBy: string | null
  ackNote: string | null
  batches: RecallBatch[]
  orders: RecallOrder[]
}

export interface RecallDetail extends RecallSummary {
  createdBy: string | null
  closedBy: string | null
  pharmacies: RecallPharmacy[]
}

/** What issuing did, returned once by POST /admin/pharmacy/recalls. */
export interface RecallIssued {
  pharmacies: number
  batches: number
  packs: number
  orders: number
}

export interface RecallInput {
  medicineCode: string
  batchNumbers: string[]
  reason: string
  severity: RecallSeverity
  reference?: string
}
