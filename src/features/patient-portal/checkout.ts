'use client'
/**
 * Paying for a purchase the server is holding, on the web (the same flow as the
 * patient app's services/live/checkout.ts): POST /patient/payments creates (or
 * returns) its Razorpay order, Razorpay Checkout takes the payment in its own
 * window (UPI, cards, net banking, wallets; card details never touch KDC+), and
 * POST /patient/payments/:code/verify has the server check the signature. Only the
 * server's answer marks it paid: the browser's callback is never trusted alone.
 *
 * Every area of the patient portal pays through payFor(); see PayResult for what
 * to show. Without Razorpay keys (Admin → Settings → Integrations) the server
 * answers "Online payments aren't available" and payFor throws that ApiError.
 */
import { api } from '@/lib/api/http'
import { ApiError } from '@/lib/api/errors'

interface CheckoutFields {
  keyId: string
  orderId: string
  amount: number
  currency: string
  name: string
  description: string
  customerId?: string
  prefill?: { name?: string | null; contact?: string | null; email?: string | null }
  notes?: Record<string, string>
}

export interface PaymentView {
  code: string
  amount: number | string
  status: 'created' | 'pending' | 'paid' | 'failed' | 'cancelled' | 'refunded' | 'partially_refunded' | string
  /** After payment: fulfilled (the purchase went through) or refunded (it couldn't, e.g. the slot was taken). */
  fulfilment?: 'pending' | 'fulfilled' | 'refunded' | null
  failureReason: string | null
  checkout?: CheckoutFields
}

export type PayResult =
  | { status: 'paid' }
  | { status: 'cancelled' }
  | { status: 'failed'; reason: string }
  /** Paid, but the purchase couldn't be completed, so the server refunded it. */
  | { status: 'refunded'; reason: string }
  /** Razorpay hasn't said yet (e.g. a UPI request not approved): the server keeps checking. */
  | { status: 'pending' }

interface RazorpaySuccess {
  razorpay_payment_id: string
  razorpay_order_id: string
  razorpay_signature: string
}
interface RazorpayInstance {
  open(): void
  on(event: 'payment.failed', cb: (r: { error?: { description?: string; reason?: string } }) => void): void
}
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance
  }
}

const SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js'
const BRAND = '#0068C8'
const POLLS = 6
const POLL_MS = 2000
const REFUNDED = 'Your money is being refunded to the same account and usually arrives in 5–7 working days.'
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** A stable key for one purchase, kept across retries so asking again returns the same payment. */
export const newIdempotencyKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

let loading: Promise<void> | null = null
/** Razorpay's script, loaded once, on the first payment (not on every page). */
function loadRazorpay(): Promise<void> {
  if (typeof window !== 'undefined' && window.Razorpay) return Promise.resolve()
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

/** Asks the server a few times; it hears from Razorpay directly too (webhook). */
async function poll(code: string): Promise<PayResult> {
  for (let i = 0; i < POLLS; i++) {
    const v = await api.get<PaymentView>(`/patient/payments/${encodeURIComponent(code)}`).catch(() => null)
    const o = v ? outcome(v) : null
    if (o) return o
    await sleep(POLL_MS)
  }
  return { status: 'pending' }
}

/**
 * Pays the held purchase `purposeCode` (an appointment, order, lab booking or
 * membership code the server returned) through Razorpay Checkout.
 * `idempotencyKey` stays the same across retries of one purchase.
 */
export async function payFor(purposeCode: string, idempotencyKey: string): Promise<PayResult> {
  const payment = await api.post<PaymentView>('/patient/payments', { purposeCode }, { 'Idempotency-Key': idempotencyKey })
  if (payment.status === 'paid') return payment.fulfilment === 'pending' ? poll(payment.code) : { status: 'paid' }
  const c = payment.checkout
  if (!c) return poll(payment.code)
  await loadRazorpay()
  if (!window.Razorpay) throw new ApiError('Couldn’t open the payment window. Please try again.', 0)

  const result = await new Promise<{ ok: RazorpaySuccess } | { dismissed: true } | { failed: string }>((resolve) => {
    let settled = false
    const done = (v: { ok: RazorpaySuccess } | { dismissed: true } | { failed: string }) => {
      if (!settled) {
        settled = true
        resolve(v)
      }
    }
    const rzp = new window.Razorpay!({
      key: c.keyId,
      order_id: c.orderId,
      amount: c.amount,
      currency: c.currency,
      name: c.name,
      description: c.description,
      ...(c.customerId ? { customer_id: c.customerId } : {}),
      prefill: { name: c.prefill?.name ?? '', contact: c.prefill?.contact ?? '', email: c.prefill?.email ?? '' },
      notes: c.notes ?? {},
      theme: { color: BRAND },
      handler: (r: RazorpaySuccess) => done({ ok: r }),
      modal: { ondismiss: () => done({ dismissed: true }), confirm_close: true },
    })
    // Razorpay keeps its window open after a failed attempt so the patient can retry; we wait for the outcome.
    rzp.on('payment.failed', (r) => {
      void r
    })
    rzp.open()
  })

  if ('dismissed' in result) {
    // Closed after paying (common with UPI): one look at the server, so a payment that went through is never shown as cancelled.
    const v = await api.get<PaymentView>(`/patient/payments/${encodeURIComponent(payment.code)}`).catch(() => null)
    const o = v ? outcome(v) : null
    if (o && o.status !== 'cancelled' && o.status !== 'failed') return o
    if (v?.status === 'paid') return poll(payment.code)
    return { status: 'cancelled' }
  }
  if ('failed' in result) return { status: 'failed', reason: result.failed }
  try {
    await api.post(`/patient/payments/${encodeURIComponent(payment.code)}/verify`, {
      razorpayOrderId: result.ok.razorpay_order_id,
      razorpayPaymentId: result.ok.razorpay_payment_id,
      razorpaySignature: result.ok.razorpay_signature,
    })
  } catch {
    // The signature didn't check out, or the server couldn't reach Razorpay: its own view decides.
  }
  return poll(payment.code)
}

/** A purchase paid earlier (e.g. the window closed mid-payment): whether it went through, without charging again. */
export async function paidLater(purposeCode: string, idempotencyKey: string): Promise<'paid' | 'refunded' | null> {
  const v = await api.post<PaymentView>('/patient/payments', { purposeCode }, { 'Idempotency-Key': idempotencyKey }).catch(() => null)
  if (!v) return null
  if (v.fulfilment === 'refunded') return 'refunded'
  return v.status === 'paid' && v.fulfilment !== 'pending' ? 'paid' : null
}
