'use client'
/**
 * Paying for a purchase the server is holding, on the web (the same flow as the
 * patient app's services/live/checkout.ts): POST /patient/payments creates (or
 * returns) its Cashfree order, Cashfree checkout (JS SDK v3, in a modal) takes the
 * payment (UPI, cards, net banking, wallets; card details never touch KDC+), and
 * POST /patient/payments/:code/verify has the server ask Cashfree about the order.
 * Only the server's answer marks it paid: the browser's result is never trusted alone.
 *
 * Every area of the patient portal pays through payFor(); see PayResult for what
 * to show. Without Cashfree set up (Admin → Settings → Integrations) the server
 * answers "Online payments aren't available" and payFor throws that ApiError.
 */
import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'

interface CheckoutFields {
  provider: 'cashfree'
  environment: 'sandbox' | 'production'
  /** The Cashfree order_id (the same as the payment code). */
  orderId: string
  paymentSessionId: string
  /** Rupees. */
  amount: number
  currency: string
  name: string
  description: string
}

export interface PaymentView {
  code: string
  amount: number | string
  status: 'created' | 'pending' | 'paid' | 'failed' | 'cancelled' | 'refunded' | 'partially_refunded' | string
  /** After payment: fulfilled (the purchase went through) or refunded (it couldn't, e.g. the slot was taken). */
  fulfilment?: 'pending' | 'fulfilled' | 'refunded' | null
  failureReason: string | null
  checkout?: CheckoutFields | null
}

export type PayResult =
  | { status: 'paid' }
  | { status: 'cancelled' }
  | { status: 'failed'; reason: string }
  /** Paid, but the purchase couldn't be completed, so the server refunded it. */
  | { status: 'refunded'; reason: string }
  /** Cashfree hasn't said yet (e.g. a UPI request not approved): the server keeps checking. */
  | { status: 'pending' }

/** What Cashfree's checkout() resolves with: exactly one of these is set. */
interface CashfreeResult {
  error?: { message?: string; code?: string; type?: string }
  paymentDetails?: { paymentMessage?: string }
  redirect?: boolean
}
interface CashfreeInstance {
  checkout(options: { paymentSessionId: string; redirectTarget?: '_modal' | '_self' | '_blank' | '_top' }): Promise<CashfreeResult>
}
declare global {
  interface Window {
    Cashfree?: (options: { mode: 'sandbox' | 'production' }) => CashfreeInstance
  }
}

const SCRIPT = 'https://sdk.cashfree.com/js/v3/cashfree.js'
const POLLS = 6
const POLL_MS = 2000
const REFUNDED = 'Your money is being refunded to the same account and usually arrives in 5–7 working days.'
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** A stable key for one purchase, kept across retries so asking again returns the same payment. */
export const newIdempotencyKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

let loading: Promise<void> | null = null
/** Cashfree's script, loaded once, on the first payment (not on every page). */
function loadCashfree(): Promise<void> {
  if (typeof window !== 'undefined' && window.Cashfree) return Promise.resolve()
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script')
    s.src = SCRIPT
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => {
      loading = null
      reject(new ApiError('Couldn’t open the payment window. Check your connection and try again.', 0))
    }
    document.head.appendChild(s)
  })
  return loading
}

const outcome = (v: PaymentView): PayResult | null => {
  if (v.fulfilment === 'refunded') return { status: 'refunded', reason: v.failureReason ? `${v.failureReason} ${REFUNDED}` : REFUNDED }
  if (v.status === 'paid') return v.fulfilment === 'pending' ? null : { status: 'paid' }
  if (v.status === 'failed') return { status: 'failed', reason: v.failureReason ?? 'The payment didn’t go through. No money was taken.' }
  if (v.status === 'cancelled') return { status: 'cancelled' }
  return null
}

/** Asks the server a few times; it hears from Cashfree directly too (webhook). */
async function poll(code: string): Promise<PayResult> {
  for (let i = 0; i < POLLS; i++) {
    const v = await api.get<PaymentView>(`/patient/payments/${encodeURIComponent(code)}`).catch(() => null)
    const o = v ? outcome(v) : null
    if (o) return o
    await sleep(POLL_MS)
  }
  return { status: 'pending' }
}

/** The patient closed the window (or the UPI app reported a drop), as opposed to a failed attempt. */
const isCancel = (e: NonNullable<CashfreeResult['error']>) => /cancel|abort|dropped|closed|dismiss/i.test(`${e.code ?? ''} ${e.type ?? ''} ${e.message ?? ''}`)

/** Asks the server to check the order with Cashfree; its view, or null if it couldn't answer. */
const verify = (code: string, orderId: string) =>
  api.post<PaymentView>(`/patient/payments/${encodeURIComponent(code)}/verify`, { orderId }).catch(() => null)

/**
 * Pays the held purchase `purposeCode` (an appointment, order, lab booking or
 * membership code the server returned) through Cashfree checkout.
 * `idempotencyKey` stays the same across retries of one purchase.
 */
export async function payFor(purposeCode: string, idempotencyKey: string): Promise<PayResult> {
  const payment = await api.post<PaymentView>('/patient/payments', { purposeCode }, { 'Idempotency-Key': idempotencyKey })
  if (payment.status === 'paid') return payment.fulfilment === 'pending' ? poll(payment.code) : { status: 'paid' }
  const c = payment.checkout
  if (!c) return poll(payment.code)
  await loadCashfree()
  if (!window.Cashfree) throw new ApiError('Couldn’t open the payment window. Please try again.', 0)

  let result: CashfreeResult
  try {
    result = await window.Cashfree({ mode: c.environment === 'production' ? 'production' : 'sandbox' }).checkout({ paymentSessionId: c.paymentSessionId, redirectTarget: '_modal' })
  } catch (e) {
    result = { error: { message: e instanceof Error ? e.message : undefined } }
  }

  if (result.error) {
    // Closed or failed, perhaps after paying (common with UPI): one look at the server, so a payment that went through is never shown as cancelled.
    const v = (await verify(payment.code, c.orderId)) ?? (await api.get<PaymentView>(`/patient/payments/${encodeURIComponent(payment.code)}`).catch(() => null))
    const o = v ? outcome(v) : null
    if (o && o.status !== 'cancelled' && o.status !== 'failed') return o
    if (v?.status === 'paid') return poll(payment.code)
    if (isCancel(result.error)) return { status: 'cancelled' }
    if (o?.status === 'failed') return o
    return { status: 'failed', reason: result.error.message || 'The payment didn’t go through. No money was taken.' }
  }
  // paymentDetails (checkout finished; not proof of payment) or redirect: the server decides either way.
  await verify(payment.code, c.orderId)
  return poll(payment.code)
}

/** A purchase paid earlier (e.g. the window closed mid-payment): whether it went through, without charging again. */
export async function paidLater(purposeCode: string, idempotencyKey: string): Promise<'paid' | 'refunded' | null> {
  const v = await api.post<PaymentView>('/patient/payments', { purposeCode }, { 'Idempotency-Key': idempotencyKey }).catch(() => null)
  if (!v) return null
  if (v.fulfilment === 'refunded') return 'refunded'
  return v.status === 'paid' && v.fulfilment !== 'pending' ? 'paid' : null
}
