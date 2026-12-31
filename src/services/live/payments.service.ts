import { api } from '@/lib/api/http'
import { listQuery, mapPage, pagedList } from '@/lib/api/list'
import type { ListParams, Paged, Transaction, TxStatus, TxType } from '@/types'
import type * as mock from '../mock/payments.service'

/** A row of GET /admin/transactions (and the head of GET /admin/transactions/:code). */
interface TxRow {
  id: string
  type: TxType
  patientId: string
  patientName: string
  title: string
  ref: string
  amount: number
  refundedAmount: number
  method: string
  gatewayRef: string | null
  status: TxStatus
  at: string
  refundedAt: string | null
  refundReason: string | null
  failureReason: string | null
}

const toTx = (t: TxRow): Transaction => ({
  id: t.id,
  type: t.type,
  patientId: t.patientId,
  patientName: t.patientName,
  title: t.title,
  ref: t.ref,
  amount: t.amount,
  refundedAmount: t.refundedAmount,
  method: t.method,
  gatewayRef: t.gatewayRef ?? '',
  status: t.status,
  at: t.at,
  refundedAt: t.refundedAt ?? undefined,
  refundReason: t.refundReason ?? undefined,
  failureReason: t.failureReason ?? undefined,
})

const PURPOSE: Record<string, string> = { Consultation: 'consultation', Pharmacy: 'pharmacy', Diagnostics: 'diagnostics', Membership: 'membership' }

/** GET /admin/transactions. */
export function listTransactions(params: ListParams): Promise<Paged<Transaction>> {
  return pagedList(params, async (p) =>
    mapPage(
      await api.get<Paged<TxRow>>(
        '/admin/transactions',
        listQuery(p, {
          sort: { id: 'code', type: 'purpose', method: null },
          filters: { type: (v) => ({ type: PURPOSE[v] }), window: 'days' },
        }),
      ),
      toTx,
    ),
  )
}

/** GET /admin/transactions/stats (last 30 days). */
export function getPaymentStats(): ReturnType<typeof mock.getPaymentStats> {
  return api.get('/admin/transactions/stats', { days: 30 })
}

/** GET /admin/transactions/:code. */
export async function getTransaction(id: string): Promise<Transaction> {
  return toTx(await api.get<TxRow>(`/admin/transactions/${encodeURIComponent(id)}`))
}

/**
 * POST /admin/transactions/:code/refund: `amount` (rupees), or everything still refundable. The server
 * refuses (409) while the purchase is still under way: cancelling it refunds it.
 * `refundedSoFar`: what the panel showed as already refunded; 409 if that changed (the same refund sent twice).
 * `reverseDoctorEarning` (consultations) also takes the fee back out of the doctor's earnings, in proportion.
 */
export async function refundTransaction(id: string, reason: string, opts: { reverseDoctorEarning?: boolean; amount?: number; refundedSoFar?: number } = {}): Promise<Transaction> {
  return toTx(await api.post<TxRow>(`/admin/transactions/${encodeURIComponent(id)}/refund`, { reason, ...(opts.amount !== undefined ? { amount: opts.amount } : {}), ...(opts.refundedSoFar !== undefined ? { refundedSoFar: opts.refundedSoFar } : {}), ...(opts.reverseDoctorEarning ? { reverseDoctorEarning: true } : {}) }))
}

/** POST /admin/transactions/:code/reconcile: asks the payment provider and applies what it reports (cash: 409). */
export async function reconcileTransaction(id: string): Promise<Transaction> {
  return toTx(await api.post<TxRow>(`/admin/transactions/${encodeURIComponent(id)}/reconcile`))
}
