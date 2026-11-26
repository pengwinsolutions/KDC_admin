import type { ListParams } from '@/types'
import { nowIso } from '@/lib/clock'
import { actorName, ApiError, audit, db, query, respond } from './core'
import { SEVERITY_LABEL, type RecallDetail, type RecallInput, type RecallIssued, type RecallSummary } from '../recalls.types'

/**
 * Demo recalls (kept in memory for the session; the demo has no batch-level stock,
 * so each recall reaches a couple of demo pharmacies with one batch each).
 */
const recalls: RecallDetail[] = []

const summary = (r: RecallDetail): RecallSummary => ({
  code: r.code, status: r.status, medicine: r.medicine, batchNumbers: r.batchNumbers, reason: r.reason, severity: r.severity,
  severityLabel: r.severityLabel, reference: r.reference, progress: r.progress, createdAt: r.createdAt, closedAt: r.closedAt, closeNote: r.closeNote,
})

/** GET /admin/pharmacy/recalls */
export const listRecalls = (params: ListParams) =>
  respond(() =>
    query(recalls.map(summary), { ...params, sort: undefined }, { search: ['code', 'reason', 'reference'] }),
  )

export const getRecall = (code: string) =>
  respond(() => {
    const r = recalls.find((x) => x.code === code)
    if (!r) throw new ApiError('Recall not found', 404)
    return structuredClone(r)
  })

export const issueRecall = (input: RecallInput) =>
  respond(() => {
    const m = db().medicines.find((x) => x.id === input.medicineCode)
    if (!m) throw new ApiError('Check the form', 422, { medicineCode: ['Not in the KDC+ catalogue'] })
    const batchNumbers = [...new Set(input.batchNumbers.map((b) => b.trim().toUpperCase()).filter(Boolean))]
    const reached = db().pharmacies.slice(0, 2)
    const pharmacies = reached.map((p, i) => ({
      pharmacy: { code: p.id, name: p.name, kind: 'partner' },
      acknowledged: false,
      acknowledgedAt: null,
      acknowledgedBy: null,
      ackNote: null,
      batches: [{ batchId: 1000 + recalls.length * 10 + i, batchNo: batchNumbers[0], expiryDate: null, status: 'recalled', previousStatus: 'active', qtyAtRecall: 12 - i * 4, reservedAtRecall: i ? 0 : 2, qtyOnHand: 12 - i * 4, qtyReserved: i ? 0 : 2, returnable: 10 - i * 2, qtyReturned: 0 }],
      orders: i ? [] : [{ code: `KDC-PO-DEMO${recalls.length + 1}`, status: 'confirmed', statusAtRecall: 'confirmed', outcome: 'short' as const, qty: 2, movedQty: 0, stillOnRecalledBatch: 2, needsRepick: true }],
    }))
    const code = `KDC-RCL-${String(recalls.length + 1).padStart(5, '0')}`
    const r: RecallDetail = {
      code,
      status: 'active',
      medicine: { code: m.id, name: m.name },
      batchNumbers,
      reason: input.reason,
      severity: input.severity,
      severityLabel: SEVERITY_LABEL[input.severity],
      reference: input.reference || null,
      createdAt: nowIso(),
      closedAt: null,
      closeNote: null,
      createdBy: actorName(),
      closedBy: null,
      pharmacies,
      progress: { pharmacies: pharmacies.length, acknowledged: 0, batches: pharmacies.length, qtyAtRecall: 20, qtyOnHand: 20, qtyReturned: 0, ordersFlagged: 1 },
    }
    recalls.unshift(r)
    audit('Issued recall', code)
    const issued: RecallIssued = { pharmacies: pharmacies.length, batches: pharmacies.length, packs: 20, orders: 1 }
    return { ...structuredClone(r), issued }
  })

export const closeRecall = (code: string, note?: string) =>
  respond(() => {
    const r = recalls.find((x) => x.code === code)
    if (!r) throw new ApiError('Recall not found', 404)
    if (r.status !== 'active') throw new ApiError('This recall is already closed.', 409)
    Object.assign(r, { status: 'closed', closedAt: nowIso(), closedBy: actorName(), closeNote: note || null })
    audit('Closed recall', code)
    return structuredClone(r)
  })
