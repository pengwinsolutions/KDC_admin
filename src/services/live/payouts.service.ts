import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { ListParams, Paged, Payout, PayoutStatus } from '@/types'
import type * as mock from '../mock/payouts.service'

interface PayoutRow {
  id: string
  doctorId: string
  doctorName: string
  specialty: string | null
  cycle: string
  consults: number
  gross: number
  commission: number
  tds: number
  net: number
  status: PayoutStatus
  bank: string | null
  ifsc: string | null
  utr: string | null
  paidAt: string | null
  note: string | null
  failureReason: string | null
}

const toPayout = (p: PayoutRow): Payout => ({
  id: p.id,
  doctorId: p.doctorId,
  doctorName: p.doctorName,
  specialty: p.specialty ?? '',
  cycle: p.cycle,
  consults: p.consults,
  gross: p.gross,
  commission: p.commission,
  tds: p.tds,
  net: p.net,
  status: p.status,
  bank: p.bank ?? '',
  ifsc: p.ifsc ?? '',
  utr: p.utr ?? undefined,
  paidAt: p.paidAt ?? undefined,
  note: p.note ?? p.failureReason ?? undefined,
})

const path = (id: string) => `/admin/payouts/${encodeURIComponent(id)}`

/** GET /admin/payouts. Sorted on the server by cycle, net or status only. */
export function listPayouts(params: ListParams): Promise<Paged<Payout>> {
  return pagedList(params, async (p) =>
    mapPage(await api.get<Paged<PayoutRow>>('/admin/payouts', listQuery(p, { sort: { bank: null } })), toPayout),
  )
}

/** GET /admin/payouts/cycles: cycle dates, newest first. */
export function listPayoutCycles(): Promise<string[]> {
  return api.get<string[]>('/admin/payouts/cycles')
}

/** GET /admin/payouts/stats. */
export function getPayoutStats(): ReturnType<typeof mock.getPayoutStats> {
  return api.get('/admin/payouts/stats')
}

/**
 * POST /admin/payouts/:code/release. Live payouts are two steps: release (the
 * transfer is sent; status "processing") and then paid with the bank's UTR
 * (POST /admin/payouts/:code/paid, `markPayoutPaid`).
 */
export async function releasePayout(id: string): Promise<Payout> {
  return toPayout(await api.post<PayoutRow>(`${path(id)}/release`))
}

/** POST /admin/payouts/release: each payout on its own; returns how many went and why the others didn't. When none could, throws with the reasons. */
export async function releasePayouts(ids: string[]): Promise<{ released: number; skipped: string[] }> {
  const r = await api.post<{ released: number; skipped: { code: string; reason: string }[] }>('/admin/payouts/release', { codes: ids })
  // Some of the server's reasons already name the payout.
  const skipped = r.skipped.map((s) => (s.reason.includes(s.code) ? s.reason : `${s.code}: ${s.reason}`))
  if (!r.released && skipped.length) throw new ApiError(skipped.join('\n'), 409)
  return { released: r.released, skipped }
}

/** POST /admin/payouts/:code/paid {utr}: the bank's reference for the transfer. */
export async function markPayoutPaid(id: string, utr: string): Promise<Payout> {
  return toPayout(await api.post<PayoutRow>(`${path(id)}/paid`, { utr }))
}

/** POST /admin/payouts/:code/failed {reason}: the bank returned the transfer; it can be released again. */
export async function markPayoutFailed(id: string, reason: string): Promise<Payout> {
  return toPayout(await api.post<PayoutRow>(`${path(id)}/failed`, { reason }))
}

/** POST /admin/payouts/:code/hold (scheduled or failed payouts only). */
export async function holdPayout(id: string, note: string): Promise<Payout> {
  return toPayout(await api.post<PayoutRow>(`${path(id)}/hold`, { reason: note }))
}

/** The full account for a transfer made by hand. */
export interface PayoutBankDetails {
  holder: string
  accountNumber: string
  ifsc: string
  bankName: string | null
  branch: string | null
}

/** GET /admin/payouts/:code/bank-details: the full account number (payouts.approve; audited every time). */
export async function getPayoutBankDetails(id: string): Promise<PayoutBankDetails> {
  const r = await api.get<PayoutBankDetails>(`${path(id)}/bank-details`)
  return { holder: r.holder, accountNumber: r.accountNumber, ifsc: r.ifsc, bankName: r.bankName ?? null, branch: r.branch ?? null }
}

/** POST /admin/payouts/cycles: builds today's cycle from cleared earnings, one payout per doctor. */
export async function runPayoutCycle(): Promise<{ cycle: string; count: number }> {
  const r = await api.post<{ cycle: string; count: number }>('/admin/payouts/cycles', {})
  return { cycle: r.cycle, count: r.count }
}
