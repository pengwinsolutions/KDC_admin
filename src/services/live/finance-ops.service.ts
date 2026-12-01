import { api } from '@/lib/api/http'
import { listQuery, pagedList } from '@/lib/api/list'
import type { ListParams, Paged } from '@/types'

export type BankAccountStatus = 'verifying' | 'verified' | 'failed'

/** GET /admin/bank-accounts row: a doctor's current payout account, masked. */
export interface DoctorBankAccount {
  id: number
  doctor: { code: string; name: string }
  /** Bank name (or the IFSC's bank prefix). */
  name: string
  holder: string
  /** Masked, e.g. "•••• 4821". */
  account: string
  ifsc: string
  branch: string | null
  type: 'Savings' | 'Current'
  status: BankAccountStatus
  failureReason: string | null
  pan: string | null
  panHolder: string | null
  submittedAt: string
  verifiedAt: string | null
}

export type RefundStatus = 'pending' | 'processing' | 'processed' | 'failed' | 'manual_pending' | 'manual_done'

/** GET /admin/refunds row. Amounts are rupees. */
export interface Refund {
  code: string
  amount: number
  reason: string | null
  status: RefundStatus
  providerRefundId: string | null
  attempts: number
  lastError: string | null
  initiatedBy: string | null
  reference: string | null
  createdAt: string
  processedAt: string | null
  transaction: string
  purpose: string
  ref: string | null
  patient: { code: string; name: string | null }
}

const noSort = (p: ListParams) => listQuery({ ...p, sort: undefined })

/** GET /admin/bank-accounts ?status=&q= (payouts.view). Newest first; not sortable. */
export function listBankAccounts(params: ListParams): Promise<Paged<DoctorBankAccount>> {
  return pagedList(params, (p) => api.get<Paged<DoctorBankAccount>>('/admin/bank-accounts', noSort(p)))
}

/** GET /admin/bank-accounts?status=verifying: how many wait for a check. */
export async function countBankAccountsToVerify(): Promise<number> {
  return (await api.get<Paged<DoctorBankAccount>>('/admin/bank-accounts', { status: 'verifying', page: 1, limit: 1 })).total
}

/** POST /admin/bank-accounts/:id/verify {approve, reason?, bankName?, branch?} (payouts.edit). Only accounts still verifying. */
export function verifyBankAccount(id: number, body: { approve: boolean; reason?: string; bankName?: string; branch?: string }) {
  return api.post(`/admin/bank-accounts/${id}/verify`, body)
}

/** GET /admin/refunds ?status=&q= (payments.view). Newest first; not sortable. */
export function listRefunds(params: ListParams): Promise<Paged<Refund>> {
  return pagedList(params, (p) => api.get<Paged<Refund>>('/admin/refunds', noSort(p)))
}

/** POST /admin/refunds/:code/retry (payments.approve): a failed provider refund goes back in the queue. */
export function retryRefund(code: string) {
  return api.post(`/admin/refunds/${encodeURIComponent(code)}/retry`)
}

/** POST /admin/refunds/:code/complete {reference} (payments.approve): a cash refund was handed back. */
export function completeRefund(code: string, reference: string) {
  return api.post(`/admin/refunds/${encodeURIComponent(code)}/complete`, { reference })
}
