/**
 * Pharmacy Wave 2 (docs/pharmacy-wave2-api.md): order intake (accept, decline, the
 * restricted cancel, the prescriber record) and delivery (riders, the delivery board,
 * dispatch, deliver with the patient's code, failed attempts, return to store, COD cash
 * hand-ins), for the Partner portal. Live only.
 *
 * `toOps` reads the Wave 2 fields of a staff order view (portal and admin list/detail),
 * so both consoles show SLA, attempts, declines and the rider the same way.
 */
import { api } from '@/lib/api/http'
import type { Paged } from '@/types'

/* ---------------------------------------------------------------- the staff view's Wave 2 fields */

export type LateReason = 'not_accepted' | 'not_packed'

export interface OrderSla {
  acceptBy: string | null
  packBy: string | null
  late: boolean
  lateReason: LateReason | null
  lateLabel: string | null
  flaggedAt: string | null
}

export interface OrderDecline {
  pharmacy: { code: string; name: string } | null
  reasonCode: DeclineReason | string
  note: string | null
  by: string | null
  at: string
}

export interface DeliveryAttempt {
  attempt: number
  /** `kind`/`agentCode` only for a KDC+ delivery agent (fleet). */
  rider: { staffId: number | null; name: string | null; mobile: string | null; kind: 'fleet' | null; agentCode: string | null }
  outAt: string | null
  pickedUpAt: string | null
  outcome: 'out' | 'delivered' | 'failed'
  failureReason: FailureReason | string | null
  note: string | null
  endedAt: string | null
}

/** Who rides: pharmacy staff, a KDC+ delivery agent (docs/delivery-fleet-api.md), a named outsider; null = not sent out yet. */
export type RiderKind = 'staff' | 'fleet' | 'other'

export interface OrderOps {
  riderStaffId: number | null
  rider: { name: string; mobile: string | null } | null
  riderKind: RiderKind | null
  /** The KDC+ delivery agent riding it (riderKind fleet). */
  fleetAgent: { code: string; name: string; mobile: string | null } | null
  accepted: boolean
  handedBackAt: string | null
  timeline: { assignedAt: string | null; acceptedAt: string | null; packedAt: string | null; dispatchedAt: string | null; deliveredAt: string | null }
  sla: OrderSla | null
  rxRecord: { verifierName: string | null; verifierRegNo: string | null; verifiedAt: string | null; prescriberName: string | null; prescriberRegNo: string | null; rxDate: string | null }
  delivery: { attempts: number; codeAttempts: number; codeLocked: boolean; deliveredTo: string | null; proofFileId: number | null; pickedUpAt: string | null }
  /** `heldBy: kdc_agent`: a KDC+ agent collected it (never handed in at the store; KDC+ settles it). */
  cash: { collectedPaise: number; collectedByStaffId: number | null; heldBy: 'kdc_agent' | 'pharmacy_rider' | null; agent: { code: string; name: string } | null; handedIn: boolean; handin: { code: string; at: string } | null } | null
  /** Detail only (empty on list rows). */
  declines: OrderDecline[]
  deliveryAttempts: DeliveryAttempt[]
  /** Pre-Wave 2 rows (no Wave 2 fields at all). */
  legacy: boolean
}

type Raw = Record<string, unknown>
const str = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v))
const num = (v: unknown): number | null => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v))
const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {})

/** The Wave 2 fields of a staff order view; tolerant of a server that sends none. */
export function toOps(row: unknown): OrderOps {
  const o = obj(row)
  const t = obj(o.timeline)
  const s = o.sla ? obj(o.sla) : null
  const rx = obj(o.rxRecord)
  const d = obj(o.delivery)
  const c = o.cash ? obj(o.cash) : null
  const rider = o.rider ? obj(o.rider) : null
  const fleet = o.fleetAgent ? obj(o.fleetAgent) : null
  const kind = str(o.riderKind)
  const cashAgent = c?.agent ? obj(c.agent) : null
  return {
    riderStaffId: num(o.riderStaffId),
    rider: rider && str(rider.name) ? { name: String(rider.name), mobile: str(rider.mobile) } : null,
    riderKind: kind === 'staff' || kind === 'fleet' || kind === 'other' ? kind : null,
    fleetAgent: fleet && str(fleet.code) ? { code: String(fleet.code), name: String(fleet.name ?? ''), mobile: str(fleet.mobile) } : null,
    accepted: Boolean(o.accepted),
    handedBackAt: str(o.handedBackAt),
    timeline: { assignedAt: str(t.assignedAt), acceptedAt: str(t.acceptedAt), packedAt: str(t.packedAt), dispatchedAt: str(t.dispatchedAt), deliveredAt: str(t.deliveredAt) },
    sla: s ? { acceptBy: str(s.acceptBy), packBy: str(s.packBy), late: Boolean(s.late), lateReason: (str(s.lateReason) as LateReason | null) ?? null, lateLabel: str(s.lateLabel), flaggedAt: str(s.flaggedAt) } : null,
    rxRecord: { verifierName: str(rx.verifierName), verifierRegNo: str(rx.verifierRegNo), verifiedAt: str(rx.verifiedAt), prescriberName: str(rx.prescriberName), prescriberRegNo: str(rx.prescriberRegNo), rxDate: str(rx.rxDate)?.slice(0, 10) ?? null },
    delivery: { attempts: num(d.attempts) ?? 0, codeAttempts: num(d.codeAttempts) ?? 0, codeLocked: Boolean(d.codeLocked), deliveredTo: str(d.deliveredTo), proofFileId: num(d.proofFileId), pickedUpAt: str(d.pickedUpAt) },
    cash: c ? { collectedPaise: num(c.collectedPaise) ?? 0, collectedByStaffId: num(c.collectedByStaffId), heldBy: c.heldBy === 'kdc_agent' || c.heldBy === 'pharmacy_rider' ? c.heldBy : null, agent: cashAgent && str(cashAgent.code) ? { code: String(cashAgent.code), name: String(cashAgent.name ?? '') } : null, handedIn: Boolean(c.handedIn), handin: c.handin ? { code: String(obj(c.handin).code ?? ''), at: String(obj(c.handin).at ?? '') } : null } : null,
    declines: Array.isArray(o.declines)
      ? o.declines.map((x) => {
          const r = obj(x)
          const p = r.pharmacy ? obj(r.pharmacy) : null
          return { pharmacy: p ? { code: String(p.code ?? ''), name: String(p.name ?? '') } : null, reasonCode: String(r.reasonCode ?? 'other'), note: str(r.note), by: str(r.by), at: String(r.at ?? '') }
        })
      : [],
    deliveryAttempts: Array.isArray(o.deliveryAttempts)
      ? o.deliveryAttempts.map((x) => {
          const r = obj(x)
          const rd = obj(r.rider)
          return { attempt: num(r.attempt) ?? 0, rider: { staffId: num(rd.staffId), name: str(rd.name), mobile: str(rd.mobile), kind: rd.kind === 'fleet' ? 'fleet' : null, agentCode: str(rd.agentCode) }, outAt: str(r.outAt), pickedUpAt: str(r.pickedUpAt), outcome: (str(r.outcome) ?? 'out') as DeliveryAttempt['outcome'], failureReason: str(r.failureReason), note: str(r.note), endedAt: str(r.endedAt) }
        })
      : [],
    legacy: o.timeline === undefined && o.sla === undefined,
  }
}

/** A KDC+ delivery agent has the order (or had it, for a closed one): they record deliver/failed in the Agent app. */
export const isFleet = (ops: Pick<OrderOps, 'riderKind'>) => ops.riderKind === 'fleet'

/* ---------------------------------------------------------------- reasons and limits */

export const MAX_DELIVERY_ATTEMPTS = 3
export const MAX_CODE_ATTEMPTS = 5

export type DeclineReason = 'out_of_stock' | 'rx_issue' | 'cannot_deliver_area' | 'store_closed' | 'other'
export const DECLINE_REASONS: { value: DeclineReason; label: string }[] = [
  { value: 'out_of_stock', label: 'Medicine out of stock' },
  { value: 'rx_issue', label: 'Prescription issue' },
  { value: 'cannot_deliver_area', label: 'Can’t deliver to this area' },
  { value: 'store_closed', label: 'Store closed' },
  { value: 'other', label: 'Other (add a note)' },
]

export type CancelReason = 'patient_requested' | 'rx_invalid'
export const CANCEL_REASONS: { value: CancelReason; label: string }[] = [
  { value: 'patient_requested', label: 'Patient asked to cancel' },
  { value: 'rx_invalid', label: 'Prescription not valid' },
]

export type FailureReason = 'not_home' | 'refused' | 'wrong_address' | 'unreachable' | 'other'
export const FAILURE_REASONS: { value: FailureReason; label: string }[] = [
  { value: 'not_home', label: 'Nobody was home' },
  { value: 'refused', label: 'Patient refused the order' },
  { value: 'wrong_address', label: 'Wrong or incomplete address' },
  { value: 'unreachable', label: 'Patient not reachable' },
  { value: 'other', label: 'Other (add a note)' },
]

/** Why a store-pickup order was never collected (POST orders/:code/not-collected). */
export type NotCollectedReason = 'no_show' | 'declined' | 'unreachable'
export const NOT_COLLECTED_REASONS: { value: NotCollectedReason; label: string }[] = [
  { value: 'no_show', label: 'Patient didn’t come' },
  { value: 'declined', label: 'Patient declined the order' },
  { value: 'unreachable', label: 'Couldn’t reach the patient' },
]

const labelOf = (list: { value: string; label: string }[], v: string | null | undefined) => (v ? (list.find((x) => x.value === v)?.label.replace(/ \(add a note\)$/, '') ?? v.replace(/_/g, ' ')) : '')
export const declineLabel = (v: string | null | undefined) => labelOf(DECLINE_REASONS, v)
export const failureLabel = (v: string | null | undefined) => labelOf(FAILURE_REASONS, v)

/* ---------------------------------------------------------------- intake */

const P = '/pharmacy-portal'
const order = (code: string) => `${P}/orders/${encodeURIComponent(code)}`

/** POST orders/:code/accept (orders.edit): stops the accept clock; idempotent. Returns the order view. */
export const acceptOrder = (code: string) => api.post<Raw>(`${order(code)}/accept`)

/** POST orders/:code/decline (orders.approve): hands the order back to KDC+; it then leaves this pharmacy. */
export const declineOrder = (code: string, reasonCode: DeclineReason, note?: string) =>
  api.post<{ code: string; handedBack: true; reasonCode: string; note: string | null }>(`${order(code)}/decline`, { reasonCode, ...(note?.trim() ? { note: note.trim().slice(0, 255) } : {}) })

/** POST orders/:code/cancel (orders.approve): only when the patient asked, or the prescription is invalid. */
export const cancelPortalOrder = (code: string, reasonCode: CancelReason, note?: string) => api.post<Raw>(`${order(code)}/cancel`, { reasonCode, ...(note?.trim() ? { reason: note.trim().slice(0, 255) } : {}) })

export interface PrescriberInput {
  prescriberName?: string | null
  prescriberRegNo?: string | null
  /** YYYY-MM-DD */
  rxDate?: string | null
}

/** PATCH orders/:code/prescriber (prescriptions.edit): null clears a field. */
export const updatePrescriber = (code: string, input: PrescriberInput) => api.patch<Raw>(`${order(code)}/prescriber`, input)

/** POST orders/:code/verify {approve: true, …prescriber}: prescriber fields need prescriptions.edit too. */
export const verifyWithPrescriber = (code: string, input: PrescriberInput) => api.post<Raw>(`${order(code)}/verify`, { approve: true, ...input })

/* ---------------------------------------------------------------- delivery */

export interface Rider {
  staffId: number
  name: string
  mobile: string | null
  outNow: number
}

/** A KDC+ delivery agent who may take this store's orders (mobile masked). */
export interface FleetRider {
  code: string
  name: string
  mobile: string | null
  vehicleType: string | null
  /** Fleet orders out with them now, any pharmacy. */
  outNow: number
  today: { deliveries: number; labJobs: number; total: number }
  /** Rupees in KDC+ custody. */
  cashInHand: number
}

const toStaffRider = (r: Raw): Rider => ({ staffId: Number(r.staffId), name: String(r.name ?? ''), mobile: str(r.mobile), outNow: Number(r.outNow ?? 0) })

/**
 * Where the delivery routes are: the Partner portal, or the KDC+ Store (`/admin/store`, Wave 3: the
 * same flow with KDC+ delivery agents and outside riders only, no photo proof). Every delivery call
 * below takes it last and defaults to the portal.
 */
export type DeliveryBase = '/pharmacy-portal' | '/admin/store'
const orderAt = (base: string, code: string) => `${base}/orders/${encodeURIComponent(code)}`

/** GET riders (delivery.edit): own riders (`rows`) and eligible KDC+ delivery agents (`fleet`, least busy first). `order` also admits agents covering its drop pincode. The KDC+ Store has no own riders (`rows` is empty). */
export async function listRiderOptions(orderCode?: string, base: DeliveryBase = P): Promise<{ rows: Rider[]; fleet: FleetRider[] }> {
  const r = await api.get<Raw[] | { rows?: Raw[]; fleet?: Raw[] }>(`${base}/riders`, orderCode ? { order: orderCode } : undefined)
  if (Array.isArray(r)) return { rows: r.map(toStaffRider), fleet: [] }
  return {
    rows: (r?.rows ?? []).map(toStaffRider),
    fleet: (r?.fleet ?? []).map((f) => {
      const t = obj(f.today)
      return { code: String(f.code), name: String(f.name ?? ''), mobile: str(f.mobile), vehicleType: str(f.vehicleType), outNow: Number(f.outNow ?? 0), today: { deliveries: Number(t.deliveries ?? 0), labJobs: Number(t.labJobs ?? 0), total: Number(t.total ?? 0) }, cashInHand: Number(f.cashInHand ?? 0) }
    }),
  }
}

/** GET riders: own riders only. */
export const listRiders = async (): Promise<Rider[]> => (await listRiderOptions()).rows

export type BoardStatus = 'packed' | 'out_for_delivery' | 'delivery_failed' | 'delivered' | 'returned'

export interface Board<T> extends Paged<T> {
  scope: 'mine' | 'all'
  counts: { packed: number; out_for_delivery: number; delivery_failed: number }
}

/** GET deliveries (delivery.view); own-only members always get `mine`. Rows: raw order views (map them). The KDC+ Store's board is always `all` (no scope sent). */
export async function getBoard(params: { scope?: 'mine' | 'all'; status?: BoardStatus; page?: number; limit?: number }, base: DeliveryBase = P): Promise<Board<Raw>> {
  const b = await api.get<Partial<Board<Raw>>>(`${base}/deliveries`, { scope: base === P ? params.scope : undefined, status: params.status, page: params.page ?? 1, limit: params.limit ?? 100 })
  const c = obj(b.counts)
  return { rows: b.rows ?? [], total: Number(b.total ?? 0), page: Number(b.page ?? 1), pageSize: Number(b.pageSize ?? 0), scope: b.scope === 'mine' ? 'mine' : 'all', counts: { packed: Number(c.packed ?? 0), out_for_delivery: Number(c.out_for_delivery ?? 0), delivery_failed: Number(c.delivery_failed ?? 0) } }
}

/** Who rides: one of the staff, a free-text outside rider, or (own-only members dispatching themselves) nobody named. */
export type RiderChoice = { riderStaffId: number } | { riderName: string; riderMobile: string } | { fleetAgentCode: string } | Record<string, never>

/** POST orders/:code/dispatch (delivery.edit): packed → out for delivery, a new code to the patient. */
export const dispatchOrder = (code: string, rider: RiderChoice, base: DeliveryBase = P) => api.post<Raw>(`${orderAt(base, code)}/dispatch`, rider)

/** POST orders/:code/reattempt (delivery.edit): delivery_failed → out again; no rider = the same one. */
export const reattemptOrder = (code: string, rider: RiderChoice, base: DeliveryBase = P) => api.post<Raw>(`${orderAt(base, code)}/reattempt`, rider)

/** POST /files (purpose delivery_proof, images only), by the person who then delivers. */
export const uploadProof = (file: File) => api.upload(file, 'delivery_proof')

/** POST orders/:code/deliver (delivery.edit): wrong code 422 errors.otp; the 5th wrong code locks (409). The KDC+ Store takes no photo (`podFileId` is refused there). */
export const deliverOrder = (code: string, input: { otp: string; deliveredTo?: string; podFileId?: number }, base: DeliveryBase = P) =>
  api.post<Raw>(`${orderAt(base, code)}/deliver`, { otp: input.otp, ...(input.deliveredTo?.trim() ? { deliveredTo: input.deliveredTo.trim().slice(0, 80) } : {}), ...(input.podFileId ? { podFileId: input.podFileId } : {}) })

/** POST orders/:code/delivery-failed (delivery.edit) */
export const recordFailedDelivery = (code: string, reason: FailureReason, note?: string, base: DeliveryBase = P) => api.post<Raw>(`${orderAt(base, code)}/delivery-failed`, { reason, ...(note?.trim() ? { note: note.trim().slice(0, 255) } : {}) })

/** POST orders/:code/return-to-store (delivery.approve): stock back to its batches, an online payment refunded. */
export const returnToStore = (code: string, note?: string, base: DeliveryBase = P) => api.post<Raw>(`${orderAt(base, code)}/return-to-store`, note?.trim() ? { note: note.trim().slice(0, 255) } : {})

/** POST orders/:code/not-collected (delivery.edit): a pickup order ready at the counter → cancelled; stock released, an online payment refunded. */
export const markNotCollected = (code: string, reason: NotCollectedReason, note?: string, base: DeliveryBase = P) => api.post<Raw>(`${orderAt(base, code)}/not-collected`, { reason, ...(note?.trim() ? { note: note.trim().slice(0, 255) } : {}) })

/** GET orders/:code/proof/:fileId/content (delivery.view); a KDC+ Store order's proof (taken by a KDC+ agent) opens from the admin order route. */
export const proofFile = (code: string, fileId: number, base: DeliveryBase = P) => api.file(`${orderAt(base === P ? P : '/admin/pharmacy', code)}/proof/${fileId}/content`)

/* ---------------------------------------------------------------- COD cash (integer paise) */

export interface RiderCash {
  /** null: cash no rider account collected (KDC+ marked the order delivered with an outside rider); a staff member hands it in. */
  riderStaffId: number | null
  name: string
  expectedPaise: number
  orders: { code: string; deliveredAt: string | null; amountPaise: number }[]
}

/** GET cash (delivery.view): delivered COD orders not handed in yet, per rider. */
export async function getCash(): Promise<{ riders: RiderCash[]; totalExpectedPaise: number }> {
  const r = await api.get<Raw>(`${P}/cash`)
  const riders = (Array.isArray(r.riders) ? r.riders : []).map((x) => {
    const o = obj(x)
    return {
      riderStaffId: o.riderStaffId == null ? null : Number(o.riderStaffId),
      name: o.riderStaffId == null ? 'Outside rider' : String(o.name ?? 'Rider'),
      expectedPaise: Number(o.expectedPaise ?? 0),
      orders: (Array.isArray(o.orders) ? o.orders : []).map((y) => {
        const l = obj(y)
        return { code: String(l.code), deliveredAt: str(l.deliveredAt), amountPaise: Number(l.amountPaise ?? 0) }
      }),
    }
  })
  return { riders, totalExpectedPaise: Number(r.totalExpectedPaise ?? riders.reduce((t, x) => t + x.expectedPaise, 0)) }
}

export interface Handin {
  code: string
  rider: { staffId: number; name: string }
  expectedPaise: number
  receivedPaise: number
  differencePaise: number
  result: 'exact' | 'short' | 'excess'
  note: string | null
  receivedBy: string | null
  at: string
  orders: { code: string; amountPaise: number }[]
}

const toHandin = (x: unknown): Handin => {
  const o = obj(x)
  const r = obj(o.rider)
  return {
    code: String(o.code ?? ''),
    rider: { staffId: Number(r.staffId), name: String(r.name ?? 'Rider') },
    expectedPaise: Number(o.expectedPaise ?? 0),
    receivedPaise: Number(o.receivedPaise ?? 0),
    differencePaise: Number(o.differencePaise ?? 0),
    result: (o.result as Handin['result']) ?? 'exact',
    note: str(o.note),
    receivedBy: str(o.receivedBy),
    at: String(o.at ?? ''),
    orders: (Array.isArray(o.orders) ? o.orders : []).map((y) => ({ code: String(obj(y).code), amountPaise: Number(obj(y).amountPaise ?? 0) })),
  }
}

/** GET cash/handins (delivery.view) */
export async function listHandins(params: { riderStaffId?: number; page?: number; limit?: number }): Promise<Paged<Handin>> {
  const p = await api.get<Paged<Raw>>(`${P}/cash/handins`, { riderStaffId: params.riderStaffId, page: params.page ?? 1, limit: params.limit ?? 20 })
  return { rows: (p.rows ?? []).map(toHandin), total: Number(p.total ?? 0), page: Number(p.page ?? 1), pageSize: Number(p.pageSize ?? 0) }
}

/** POST cash/handins (delivery.approve); `key` makes a retried submit return the same hand-in. */
export async function recordHandin(input: { riderStaffId: number; orderCodes: string[]; amountReceived: number; note?: string }, key: string): Promise<Handin> {
  return toHandin(await api.post<Raw>(`${P}/cash/handins`, { riderStaffId: input.riderStaffId, orderCodes: input.orderCodes, amountReceived: Math.round(input.amountReceived), ...(input.note?.trim() ? { note: input.note.trim().slice(0, 255) } : {}) }, { 'Idempotency-Key': key }))
}
