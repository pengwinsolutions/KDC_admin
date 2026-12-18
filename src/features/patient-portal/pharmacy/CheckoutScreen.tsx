'use client'
/**
 * Checkout (the app's CheckoutScreen and its live hold → pay flow): address, delivery
 * window, payment method, then POST /patient/pharmacy/orders. Cash on delivery is
 * placed at once; online holds the order and pays it through payFor() (Cashfree), and a
 * retry pays the same held order rather than placing another.
 */
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, BadgeIndianRupee, Check, Clock, CreditCard, FileText, Loader2, Lock, MapPinOff, Plus, ShieldAlert, ShieldCheck, Store } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { ApiError, errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { AddressPicker, type AddressView } from '@/features/patient-portal/shared/pickers'
import { newIdempotencyKey, payFor, type PayResult } from '@/features/patient-portal/checkout'
import { CardSkeleton, EmptyState, FlowLayout, PageHeader, Section, Stepper, SummaryCard, rupees } from '@/features/patient-portal/ui/premium'
import { cancelPharmacyOrder, checkServiceable, forgetServiceable, isNotServiceable, memberPrice, notServiceableText, openDeliverySlots, placeOrder, priceOf, type DeliverySlot } from '@/services/portal/patient-pharmacy'
import { cart, isStaleUpload, rxCoverage, rxPayload } from './cart'
import { MedicineThumb } from './parts'
import { billRows, flowSteps, useCartBill } from './CartScreen'

type Method = 'online' | 'cod'

/** One key per held order, kept so paying again later (from tracking) returns the same payment. */
export const payKeyFor = (code: string) => {
  const k = `kdc-my-pay:${code}`
  try {
    const existing = window.localStorage.getItem(k)
    if (existing) return existing
    const fresh = newIdempotencyKey()
    window.localStorage.setItem(k, fresh)
    return fresh
  } catch {
    return newIdempotencyKey()
  }
}

/**
 * The Idempotency-Key for placing this cart: the same order (lines, address, slot, payment,
 * prescription) sent again within a few minutes, from this tab or another, reuses the key, so
 * the server places it once. Forgotten once the order is placed.
 */
const PLACE_KEY = 'kdc-my-place-key'
const PLACE_KEY_MS = 10 * 60_000
function placeKeyFor(signature: string): string {
  try {
    const raw = window.localStorage.getItem(PLACE_KEY)
    const seen = raw ? (JSON.parse(raw) as { sig?: string; key?: string; at?: number }) : null
    if (seen?.key && seen.sig === signature && Date.now() - (seen.at ?? 0) < PLACE_KEY_MS) return seen.key
    const key = newIdempotencyKey()
    window.localStorage.setItem(PLACE_KEY, JSON.stringify({ sig: signature, key, at: Date.now() }))
    return key
  } catch {
    return newIdempotencyKey()
  }
}
const forgetPlaceKey = () => {
  try {
    window.localStorage.removeItem(PLACE_KEY)
  } catch {
    // Storage blocked: nothing was kept.
  }
}

const STALE_UPLOAD = 'Your uploaded prescription has expired or was already used for another order. Upload it again to place this order.'

const RESULT_TEXT: Record<Exclude<PayResult['status'], 'paid'>, string> = {
  cancelled: 'Payment cancelled',
  failed: 'Payment didn’t go through',
  refunded: 'Payment refunded',
  pending: 'Waiting for your bank',
}

export function CheckoutScreen() {
  const router = useRouter()
  const { lines, rx, ready, rate, rules, bill, flagged } = useCartBill()
  const coverage = rxCoverage(lines, rx)
  const [address, setAddress] = useState<AddressView | null>(null)
  const [now, setNow] = useState(() => Date.now())
  /** Windows the server has refused (closed sooner than this clock thinks). */
  const [closed, setClosed] = useState<string[]>([])
  const [choice, setSlot] = useState<DeliverySlot | null>(null)
  const [method, setMethod] = useState<Method | null>(null)
  const [busy, setBusy] = useState<null | 'placing' | 'paying'>(null)
  const [error, setError] = useState<string | null>(null)
  const [held, setHeld] = useState<{ code: string; total: number; holdExpiresAt?: string | null } | null>(null)
  const [outcome, setOutcome] = useState<{ status: Exclude<PayResult['status'], 'paid'>; reason?: string } | null>(null)
  const submitting = useRef(false)
  /** Pincode → can medicines be delivered there (GET /public/pharmacy/serviceable); `null` while unknown. */
  const [served, setServed] = useState<Record<string, { ok: boolean; message: string } | null>>({})
  /** Pincodes checkout refused (422 pincode_not_serviceable), whatever the lookup said. */
  const [refused, setRefused] = useState<string[]>([])
  const [addressList, setAddressList] = useState<AddressView[]>([])
  const [addSignal, setAddSignal] = useState(0)
  const addressRef = useRef<HTMLDivElement>(null)
  const asked = useRef(new Set<string>())

  // Check each saved address's pincode as the list loads (and when one is added). A failed
  // lookup leaves it unknown: the server checks again when the order is placed.
  const onAddresses = useCallback((list: AddressView[]) => {
    setAddressList(list)
    for (const pin of new Set(list.map((a) => a.pincode.trim()))) {
      if (!pin || asked.current.has(pin)) continue
      asked.current.add(pin)
      checkServiceable(pin)
        .then((r) => setServed((m) => ({ ...m, [pin]: { ok: r.serviceable, message: r.serviceable ? r.message : r.message || notServiceableText(pin) } })))
        .catch(() => {
          asked.current.delete(pin)
          setServed((m) => ({ ...m, [pin]: null }))
        })
    }
  }, [])
  const unserved = (pin: string) => refused.includes(pin) || served[pin]?.ok === false
  const unservedText = (pin: string) => (served[pin]?.ok === false ? served[pin].message : notServiceableText(pin))
  const pincode = address?.pincode.trim() ?? null
  const blocked = pincode !== null && unserved(pincode)
  const alternative = blocked ? addressList.find((a) => a.id !== address?.id && served[a.pincode.trim()]?.ok === true && !refused.includes(a.pincode.trim())) : undefined
  const toAddress = () => addressRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  // Windows close as the day goes on: re-check often, keeping the choice while it's open.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(t)
  }, [])
  const openNow = openDeliverySlots(new Date(now), closed)
  const slots = openNow.length ? openNow : openDeliverySlots(new Date(now))
  const slot: DeliverySlot = choice && slots.some((s) => s.value === choice) ? choice : slots[0].value

  // The method the server allows: cash on delivery unless online payments are set up.
  const chosen: Method | null = method ?? (rules ? (rules.cash ? 'cod' : rules.online ? 'online' : null) : null)

  if (!ready || !rules)
    return (
      <>
        <PageHeader title="Checkout" back={{ href: '/my/pharmacy/cart', label: 'Cart' }} />
        <Stepper steps={flowSteps(rules?.pickup)} current={2} />
        <FlowLayout summary={<CardSkeleton rows={5} />}>
          <CardSkeleton rows={3} />
          <CardSkeleton rows={2} />
          <CardSkeleton rows={2} />
        </FlowLayout>
      </>
    )

  if (!lines.length && !held)
    return (
      <>
        <PageHeader title="Checkout" back={{ href: '/my/pharmacy', label: 'Pharmacy' }} />
        <EmptyState icon={<CreditCard />} title="Your cart is empty" body="Add medicines first, then check out here." action={<Button asChild size="lg" className="shadow-cta"><Link href="/my/pharmacy/search">Browse medicines</Link></Button>} />
      </>
    )

  const finished = (code: string) => {
    forgetPlaceKey()
    cart.clear()
    router.replace(`/my/pharmacy/placed/${encodeURIComponent(code)}`)
  }

  const pay = async (code: string) => {
    setBusy('paying')
    try {
      const r = await payFor(code, payKeyFor(code))
      if (r.status === 'paid') return finished(code)
      if (r.status === 'pending') {
        // The server keeps checking with the bank; the order page shows when it's through.
        cart.clear()
        toast.message('Waiting for your bank to confirm the payment')
        return router.replace(`/my/orders/${encodeURIComponent(code)}`)
      }
      if (r.status === 'refunded') setHeld(null)
      setOutcome({ status: r.status, reason: 'reason' in r ? r.reason : undefined })
    } catch (e) {
      setOutcome({ status: 'failed', reason: errorText(e) })
    } finally {
      setBusy(null)
      submitting.current = false
    }
  }

  /** Lets go of the held order (unpaid, so nothing to refund) so the address, slot or payment can change. */
  const startOver = async () => {
    if (!held || submitting.current) return
    submitting.current = true
    setBusy('placing')
    try {
      await cancelPharmacyOrder(held.code, 'Changed the address, slot or payment before paying')
    } catch {
      // Already lapsed or cancelled: nothing is held either way.
    } finally {
      setHeld(null)
      setOutcome(null)
      setBusy(null)
      submitting.current = false
    }
  }

  const place = async () => {
    if (submitting.current) return
    setError(null)
    if (held) {
      submitting.current = true
      return pay(held.code)
    }
    if (isStaleUpload(rx)) {
      cart.attach(null)
      toast.error(STALE_UPLOAD, { duration: 10_000 })
      return router.push('/my/pharmacy/prescription')
    }
    if (!coverage.covered) {
      toast.message('Upload your prescription first', { description: coverage.missing.length ? `Not covered: ${coverage.missing.map((m) => m.name).join(', ')}` : undefined })
      return router.push('/my/pharmacy/prescription')
    }
    if (!address) return setError(rules.pickup ? 'Add your address first, so we can find the nearest store.' : 'Add a delivery address first.')
    if (blocked && pincode) {
      setError(unservedText(pincode))
      return toAddress()
    }
    if (!chosen) return setError('No payment method is available right now. Please try again later.')
    const out = lines.filter((l) => !l.item.inStock)
    if (out.length) return setError(`Out of stock right now: ${out.map((l) => l.item.name).join(', ')}. Remove ${out.length === 1 ? 'it' : 'them'} from your cart.`)
    if (flagged.length) return setError(`${flagged.map((f) => `${f.name}: ${f.problem}`).join('. ')}. Change it in your cart to continue.`)
    submitting.current = true
    setBusy('placing')
    try {
      const input = { lines: lines.map((l) => ({ medicineCode: l.code, qty: l.qty })), addressId: address.id, slot, paymentMethod: chosen, ...rxPayload(rx) }
      const order = await placeOrder(input, placeKeyFor(JSON.stringify(input)))
      if (chosen === 'online' && order.paymentRequired) {
        forgetPlaceKey()
        setHeld({ code: order.code, total: Number(order.bill.total), holdExpiresAt: order.holdExpiresAt })
        return pay(order.code)
      }
      finished(order.code)
    } catch (e) {
      submitting.current = false
      if (e instanceof ApiError && e.fields.prescriptionFileIds) {
        // Expired (the server keeps an unused upload for a day) or already used by another order.
        cart.attach(null)
        toast.error(STALE_UPLOAD, { duration: 10_000 })
        return router.push('/my/pharmacy/prescription')
      }
      if (isNotServiceable(e)) {
        // The cart stays as it is: only the address needs to change.
        const pin = address.pincode.trim()
        forgetServiceable(pin)
        setRefused((r) => (r.includes(pin) ? r : [...r, pin]))
        setError(e instanceof ApiError ? (e.fields.addressId?.[0] ?? e.message) : notServiceableText(pin))
        return toAddress()
      }
      setError(errorText(e))
      if (e instanceof ApiError && e.fields.slot) {
        // The server says this window has closed: close it here too and move to the next one.
        setClosed((c) => (c.includes(slot) ? c : [...c, slot]))
        setNow(Date.now())
      }
    } finally {
      setBusy((b) => (b === 'placing' ? null : b))
    }
  }

  const total = held?.total ?? bill?.total ?? 0
  const cta = busy === 'placing' ? 'Placing your order…' : busy === 'paying' ? 'Waiting for payment…' : held ? `Retry payment · ${rupees(total)}` : chosen === 'online' ? `Pay ${rupees(total)}` : `Place order · ${rupees(total)}`

  const uncovered = coverage.required && !coverage.covered
  const placeButton = (
    <Button size="lg" className="w-full shadow-cta" onClick={() => void place()} disabled={busy !== null || !rules.ordering} aria-busy={busy !== null}>
      {busy ? <Loader2 className="animate-spin" /> : null}
      {uncovered && !held ? 'Add prescription' : blocked && !held ? rules.pickup ? 'Choose another address' : 'Choose a delivery address' : cta}
    </Button>
  )

  return (
    <>
      <PageHeader title="Checkout" subtitle={`${lines.length} ${lines.length === 1 ? 'item' : 'items'} · ${rules.pickup ? 'collected from' : 'delivered by'} a KDC+ partner pharmacy`} back={{ href: '/my/pharmacy/cart', label: 'Cart' }} />
      <Stepper steps={flowSteps(rules?.pickup)} current={2} incomplete={uncovered ? [1] : []} />
      <FlowLayout
        mobileBar={
          <div className="flex items-center gap-3">
            <div className="min-w-0 shrink-0">
              <p className="text-caption text-ink-500">Total payable</p>
              <p className="tnum font-display text-title-sm font-extrabold text-ink-900">{rupees(total)}</p>
            </div>
            <div className="min-w-0 flex-1">{placeButton}</div>
          </div>
        }
        summary={
          <SummaryCard
            title="Order summary"
            rows={billRows(lines, bill, rate?.plan ?? null, rules.pickup)}
            total={total}
            totalLabel="Total payable"
            lead={
              !coverage.required ? null : coverage.covered ? (
                <p className="flex items-center gap-2 text-body-sm font-medium text-vital-700">
                  <ShieldCheck className="size-4" />
                  {rx?.source === 'upload' ? 'Prescription uploaded' : 'Covered by your KDC+ prescription'}
                </p>
              ) : (
                <p className="flex items-start gap-2 text-body-sm font-medium text-critical-700">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                  <span>Prescription needed for {coverage.missing.map((m) => m.name).join(', ')}</span>
                </p>
              )
            }
            action={
              <div className="space-y-3">
                {error ? (
                  <p className="flex items-start gap-2 rounded-tile bg-critical-50 p-3 text-body-sm text-critical-700" role="alert">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    <span>
                      {error}
                      {/prescription/i.test(error) ? (
                        <>
                          {' '}
                          <Link href="/my/pharmacy/prescription" className="font-semibold underline">
                            Add a prescription
                          </Link>
                        </>
                      ) : null}
                      {/deliver medicines to/i.test(error) ? (
                        <>
                          {' '}
                          <button type="button" onClick={toAddress} className="font-semibold underline">
                            Change address
                          </button>
                        </>
                      ) : null}
                    </span>
                  </p>
                ) : null}
                {placeButton}
              </div>
            }
            note={!rules.ordering ? 'Medicine ordering is paused right now.' : bill?.toFree ? `Add ${rupees(bill.toFree)} more for free delivery.` : 'What you see is what you pay: the server charges this total.'}
          />
        }
      >
        {uncovered ? (
          <div className="flex flex-wrap items-center gap-3 rounded-card bg-critical-50 p-4 ring-1 ring-inset ring-critical-100" role="alert">
            <FileText className="size-5 shrink-0 text-critical-600" />
            <div className="min-w-0 flex-1">
              <p className="text-body-sm font-bold text-critical-700">Prescription required</p>
              <p className="text-caption text-critical-700/90">
                {rx?.source === 'kdc' ? `${rx.label} doesn’t cover ${coverage.missing.map((m) => m.name).join(', ')}.` : `Add a prescription covering ${coverage.missing.map((m) => m.name).join(', ')}.`} Upload one to place this order.
              </p>
            </div>
            <Button asChild size="sm" variant="destructive">
              <Link href="/my/pharmacy/prescription">Add prescription</Link>
            </Button>
          </div>
        ) : null}
        {held && !busy ? (
          <div className="flex flex-wrap items-center gap-3 rounded-card bg-brand-50 p-4 ring-1 ring-inset ring-brand-100" role="status">
            <Lock className="size-5 shrink-0 text-brand-600" />
            <p className="min-w-0 flex-1 text-body-sm text-ink-700">
              Order <span className="font-semibold">{held.code}</span> is held with this address, slot and payment until it’s paid. To change them, start again: nothing has been charged.
            </p>
            <Button size="sm" variant="secondary" onClick={() => void startOver()}>
              Change address or slot
            </Button>
          </div>
        ) : null}
        {rules.pickup ? (
          <div className="flex items-start gap-3 rounded-card bg-brand-50 p-4 ring-1 ring-inset ring-brand-100" role="status">
            <Store className="mt-0.5 size-5 shrink-0 text-brand-600" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-body-sm font-bold text-brand-800">Store pickup</p>
              <p className="text-body-sm text-ink-700">Collect your medicines from the KDC+ partner pharmacy nearest your address. Once they’re packed we’ll send you the store’s address and a pickup code. No delivery fee.</p>
            </div>
          </div>
        ) : null}
        <fieldset disabled={Boolean(held) || busy !== null} className="m-0 min-w-0 border-0 p-0">
        <div ref={addressRef} className="scroll-mt-24">
          <Section title={rules.pickup ? 'Your address (to find the nearest store)' : 'Delivery address'}>
            {blocked && pincode ? (
              <div className="mb-4 rounded-tile bg-critical-50 p-4 ring-1 ring-inset ring-critical-100" role="alert">
                <p className="flex items-start gap-2 text-body-sm font-bold text-critical-700">
                  <MapPinOff className="mt-0.5 size-4 shrink-0" />
                  <span>We don’t deliver medicines to {pincode} yet</span>
                </p>
                <p className="mt-1 pl-6 text-caption text-critical-700/90">Choose another address or add a new one. Your cart is kept.</p>
                <div className="mt-3 flex flex-wrap gap-2 pl-6">
                  {alternative ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        setAddress(alternative)
                        setError(null)
                      }}
                    >
                      {rules.pickup ? 'Use' : 'Deliver to'} {alternative.label} ({alternative.pincode})
                    </Button>
                  ) : null}
                  <Button size="sm" variant="secondary" onClick={() => setAddSignal((n) => n + 1)}>
                    <Plus />
                    Add another address
                  </Button>
                </div>
              </div>
            ) : null}
            <AddressPicker
              value={address?.id ?? null}
              onChange={(a) => {
                setAddress(a)
                if (error && /deliver medicines to/i.test(error)) setError(null)
              }}
              onAddresses={onAddresses}
              note={(a) => (unserved(a.pincode.trim()) ? { text: `No medicine delivery to ${a.pincode.trim()} yet`, blocked: true } : null)}
              addSignal={addSignal}
            />
          </Section>
        </div>
        </fieldset>

        <fieldset disabled={Boolean(held) || busy !== null} className="m-0 min-w-0 border-0 p-0">
        <Section title={rules.pickup ? 'Collect between' : 'Delivery slot'} description="Today’s windows close an hour before they end.">
          <div role="radiogroup" aria-label={rules.pickup ? 'Collect between' : 'Delivery slot'} className="grid gap-3 sm:grid-cols-3">
            {slots.map((s) => {
              const on = s.value === slot
              return (
                <button
                  key={s.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setSlot(s.value)}
                  className={cn('rounded-tile p-4 text-left transition-all focus-visible:outline-2 focus-visible:outline-brand-600', on ? 'bg-brand-600 text-white shadow-cta' : 'bg-white text-ink-800 ring-1 ring-inset ring-ink-100 hover:-translate-y-0.5 hover:shadow-tile')}
                >
                  <Clock className={cn('size-4', on ? 'text-white/80' : 'text-ink-400')} />
                  <span className="mt-2 block text-body-sm font-bold">{s.day}</span>
                  <span className={cn('block text-caption', on ? 'text-white/80' : 'text-ink-500')}>
                    {s.time} · {s.date}
                  </span>
                </button>
              )
            })}
          </div>
        </Section>
        </fieldset>

        <Section title="Payment method">
          <div role="radiogroup" aria-label="Payment method" className="grid gap-3">
            <PayOption
              on={chosen === 'online'}
              disabled={!rules.online || Boolean(held)}
              onClick={() => setMethod('online')}
              icon={<CreditCard className="size-5" />}
              title="Pay online"
              body={rules.online ? 'UPI, cards, net banking or wallets, through Cashfree' : 'Online payments aren’t available right now'}
            />
            {rules.cash ? <PayOption on={chosen === 'cod'} disabled={Boolean(held)} onClick={() => setMethod('cod')} icon={<BadgeIndianRupee className="size-5" />} title={rules.pickup ? 'Pay at the store' : 'Cash on delivery'} body={rules.pickup ? 'Pay the pharmacy when you collect' : 'Pay the delivery partner directly'} /> : null}
            {!rules.cash && !rules.online ? <p className="text-body-sm text-critical-700">No payment method is available right now. Please try again later.</p> : null}
          </div>
        </Section>

        <Section title="Items" description={rx ? (rx.source === 'upload' ? `Prescription: ${rx.name}` : `Prescription: ${rx.label}`) : undefined} padded={false}>
          <ul className="divide-y divide-ink-50 px-5 pb-2 sm:px-6">
            {lines.map((l) => (
              <li key={l.code} className="flex items-center gap-3 py-3">
                <MedicineThumb m={l.item} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body-sm font-semibold text-ink-900">{l.item.name}</span>
                  <span className="block text-caption text-ink-400">
                    Qty {l.qty} · {l.item.pack}
                  </span>
                </span>
                <span className="tnum text-body-sm font-bold text-ink-900">{rupees(memberPrice(priceOf(l.item), rate?.pct ?? 0) * l.qty)}</span>
              </li>
            ))}
          </ul>
          {rx ? (
            <p className="flex items-center gap-2 border-t border-ink-50 px-5 py-3 text-caption text-ink-500 sm:px-6">
              <FileText className="size-4 text-ink-400" />
              {rx.source === 'upload' ? 'Our registered pharmacist verifies your prescription before dispatch.' : coverage.covered ? 'Covered by your KDC+ prescription.' : `Your KDC+ prescription doesn’t cover ${coverage.missing.map((m) => m.name).join(', ')}.`}
            </p>
          ) : null}
        </Section>
      </FlowLayout>

      <Dialog open={outcome !== null} onOpenChange={(o) => !o && setOutcome(null)}>
        {outcome ? (
          <DialogContent title={RESULT_TEXT[outcome.status]} description={held ? `Order ${held.code}` : undefined}>
            <DialogBody>
              <p className="text-body-sm text-ink-600">{outcome.reason ?? (outcome.status === 'cancelled' ? 'You closed the payment window. Nothing was charged.' : 'The payment didn’t go through. Nothing was charged.')}</p>
              {held ? <p className="mt-3 rounded-tile bg-vital-50 p-3 text-body-sm font-medium text-vital-700">Your medicines are held for a few minutes while you retry. If you leave, you can pay from the order page until the hold ends.</p> : null}
            </DialogBody>
            <DialogFooter>
              {held ? (
                <>
                  <Button variant="secondary" onClick={() => router.push(`/my/orders/${encodeURIComponent(held.code)}`)}>
                    View order
                  </Button>
                  <Button
                    className="shadow-cta"
                    onClick={() => {
                      setOutcome(null)
                      void place()
                    }}
                  >
                    Retry payment
                  </Button>
                </>
              ) : (
                <Button onClick={() => setOutcome(null)}>
                  <Check />
                  Choose again
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  )
}

function PayOption({ on, disabled, onClick, icon, title, body }: { on: boolean; disabled?: boolean; onClick: () => void; icon: React.ReactNode; title: string; body: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={disabled && !on}
      onClick={onClick}
      className={cn('flex w-full items-center gap-4 rounded-tile p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-60', on ? 'bg-brand-50/60 ring-2 ring-inset ring-brand-600' : 'bg-white ring-1 ring-inset ring-ink-100 hover:bg-ink-50/50')}
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-ink-50 text-ink-600">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-body font-semibold text-ink-900">{title}</span>
        <span className="block text-caption text-ink-500">{body}</span>
      </span>
      <span className={cn('grid size-5 shrink-0 place-items-center rounded-full', on ? 'bg-brand-600' : 'ring-1 ring-inset ring-ink-300')}>{on ? <span className="size-2 rounded-full bg-white" /> : null}</span>
    </button>
  )
}
