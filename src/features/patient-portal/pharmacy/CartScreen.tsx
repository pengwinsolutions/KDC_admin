'use client'
/** The cart (the app's CartScreen): quantities, prescription coverage, member savings, bill, on to checkout. */
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Crown, FileText, Plus, ShieldCheck, ShoppingCart, Upload, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge, CardSkeleton, EmptyState, FlowLayout, PageHeader, Section, Stepper, SummaryCard, rupees, type SummaryRow } from '@/features/patient-portal/ui/premium'
import { LIVE } from '@/lib/api/config'
import { getMedicines, memberPrice, pharmacyBill, priceOf, quoteCart, type CartQuote, type MedicineView } from '@/services/portal/patient-pharmacy'
import { cart, rxCoverage, useCart, type CartLine } from './cart'
import { medicineHref, MedicineThumb, PriceLine, QtyStepper, RxBadge, useMemberRate, usePharmacyRules } from './parts'

export const flowSteps = (pickup = false) => ['Cart', 'Prescription', pickup ? 'Pickup & payment' : 'Delivery & payment']

/** Fresh prices and stock for what's in the cart, once per visit to the page. */
function useRefreshCart(lines: CartLine[], ready: boolean) {
  const done = useRef(false)
  useEffect(() => {
    if (!ready || done.current || !lines.length) return
    done.current = true
    // A few lookups at a time (the catalogue has no lookup by a list of codes), not one burst per line.
    void getMedicines(lines.map((l) => l.code)).then((items) => cart.refresh(items.filter((m): m is NonNullable<typeof m> => Boolean(m))))
  }, [ready, lines])
}

/**
 * The cart's bill. The server's quote (as the app does) once it answers: today's prices, the KDC+ Plus
 * saving and delivery fee exactly as placing the order would charge, and lines it can't sell as asked
 * ("Only 2 left in stock"). Until then, or if it can't answer, the same arithmetic done here.
 */
export function useCartBill() {
  const { lines, rx, ready, count } = useCart()
  const rate = useMemberRate()
  const rules = usePharmacyRules()
  const subtotal = lines.reduce((t, l) => t + priceOf(l.item) * l.qty, 0)
  const local = rules ? pharmacyBill(subtotal, rate?.pct ?? 0, rules) : null
  const key = JSON.stringify(lines.map((l) => [l.code, l.qty]))
  const [quote, setQuote] = useState<{ key: string; q: CartQuote } | null>(null)
  useEffect(() => {
    if (!LIVE || !ready || !lines.length) return
    let live = true
    // A short pause so stepping a quantity up asks once, not per click.
    const t = setTimeout(() => {
      quoteCart(lines.map((l) => ({ medicineCode: l.code, qty: l.qty })))
        .then((q) => live && setQuote({ key, q }))
        .catch(() => undefined)
    }, 350)
    return () => {
      live = false
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the lines
  }, [key, ready])
  const q = quote?.key === key ? quote.q : null
  const bill = q && local
    ? { ...q.bill, toFree: q.bill.deliveryFee ? Math.max(0, Math.ceil(q.freeDeliveryAbove - (q.bill.subtotal - q.bill.memberSaving))) : 0 }
    : local
  return { lines, rx, ready, count, rate, rules, subtotal: bill?.subtotal ?? subtotal, bill, flagged: q?.flagged ?? [], priced: Boolean(q) || !LIVE }
}

export function billRows(lines: CartLine[], bill: ReturnType<typeof pharmacyBill> | null, plan: string | null, pickup = false): SummaryRow[] {
  const rows: SummaryRow[] = [{ label: `Item total (${lines.length})`, value: rupees(bill?.subtotal ?? 0) }]
  if (bill?.memberSaving) rows.push({ label: `KDC+ Plus saving${plan ? ` (${plan})` : ''}`, value: `−${rupees(bill.memberSaving)}`, tone: 'saving' })
  rows.push({ label: pickup ? 'Store pickup' : 'Delivery fee', value: !bill ? '…' : bill.deliveryFee ? rupees(bill.deliveryFee) : 'FREE', tone: bill && !bill.deliveryFee ? 'saving' : 'default' })
  return rows
}

export function CartScreen() {
  const router = useRouter()
  const { lines, rx, ready, rate, rules, bill, flagged } = useCartBill()
  useRefreshCart(lines, ready)
  const coverage = rxCoverage(lines, rx)
  const outOfStock = lines.filter((l) => !l.item.inStock)
  // What the server can't sell as asked (more than is in stock, the per-order limit) beyond plain out of stock.
  const short = flagged.filter((f) => !outOfStock.some((l) => l.code === f.code))

  if (!ready)
    return (
      <>
        <PageHeader title="Cart" back={{ href: '/my/pharmacy', label: 'Pharmacy' }} />
        <FlowLayout summary={<CardSkeleton rows={4} />}>
          <CardSkeleton rows={4} />
          <CardSkeleton rows={2} />
        </FlowLayout>
      </>
    )

  if (!lines.length)
    return (
      <>
        <PageHeader title="Cart" back={{ href: '/my/pharmacy', label: 'Pharmacy' }} />
        <EmptyState
          icon={<ShoppingCart />}
          title="Your cart is empty"
          body="Add medicines from your prescription, or search for what you need."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild size="lg" className="shadow-cta">
                <Link href="/my/pharmacy/prescription">
                  <Upload />
                  Upload prescription
                </Link>
              </Button>
              <Button asChild size="lg" variant="secondary">
                <Link href="/my/pharmacy/search">Browse medicines</Link>
              </Button>
            </div>
          }
        />
      </>
    )

  const proceed = () => {
    if (outOfStock.length) return toast.error(`Remove ${outOfStock.map((l) => l.item.name).join(', ')} to continue: out of stock right now.`)
    if (short.length) return toast.error(short.map((f) => `${f.name}: ${f.problem}`).join('. '), { description: 'Change the quantity to continue.' })
    if (!coverage.covered) {
      toast.message('Upload your prescription first')
      return router.push('/my/pharmacy/prescription')
    }
    router.push('/my/pharmacy/checkout')
  }

  return (
    <>
      <PageHeader title="Cart" subtitle={`${lines.length} ${lines.length === 1 ? 'item' : 'items'}`} back={{ href: '/my/pharmacy', label: 'Pharmacy' }} />
      <Stepper steps={flowSteps(rules?.pickup)} current={0} />
      <FlowLayout
        summary={
          <SummaryCard
            title="Bill summary"
            rows={billRows(lines, bill, rate?.plan ?? null, rules?.pickup)}
            total={bill?.total ?? 0}
            totalLabel="Total payable"
            note={bill?.toFree ? `Add ${rupees(bill.toFree)} more for free delivery.` : `${rules?.pickup ? 'Pickup time' : 'Delivery slot'} and payment are chosen at checkout.`}
            action={
              <Button size="lg" className="w-full shadow-cta" onClick={proceed} disabled={!bill}>
                {coverage.covered ? 'Proceed to checkout' : 'Add prescription'}
              </Button>
            }
          />
        }
      >
        {coverage.required && coverage.covered && rx ? (
          <div className="flex items-center gap-3 rounded-card bg-vital-50 p-4 ring-1 ring-inset ring-vital-100" role="status">
            <ShieldCheck className="size-5 shrink-0 text-vital-600" />
            <div className="min-w-0 flex-1">
              <p className="text-body-sm font-bold text-vital-700">{rx.source === 'upload' ? 'Prescription uploaded' : 'Prescription verified'}</p>
              <p className="truncate text-caption text-vital-700/80">{rx.source === 'upload' ? `${rx.name} · our pharmacist checks it before dispatch` : rx.label}</p>
            </div>
            <Link href="/my/pharmacy/prescription" className="shrink-0 text-body-sm font-semibold text-vital-700 hover:underline">
              Change
            </Link>
          </div>
        ) : null}
        {coverage.required && !coverage.covered ? (
          <div className="flex flex-wrap items-center gap-3 rounded-card bg-critical-50 p-4 ring-1 ring-inset ring-critical-100" role="alert">
            <FileText className="size-5 shrink-0 text-critical-600" />
            <div className="min-w-0 flex-1">
              <p className="text-body-sm font-bold text-critical-700">Prescription required</p>
              <p className="text-caption text-critical-700/90">Upload a prescription covering {coverage.missing.map((m) => m.name).join(', ')} to continue.</p>
            </div>
            <Button asChild size="sm" variant="destructive">
              <Link href="/my/pharmacy/prescription">Upload</Link>
            </Button>
          </div>
        ) : null}
        {outOfStock.length ? (
          <div className="flex items-start gap-3 rounded-card bg-caution-50 p-4 ring-1 ring-inset ring-caution-100" role="alert">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-caution-700" />
            <p className="text-body-sm text-caution-700">
              <span className="font-bold">Out of stock right now: </span>
              {outOfStock.map((l) => l.item.name).join(', ')}. Remove {outOfStock.length === 1 ? 'it' : 'them'} to place your order.
            </p>
          </div>
        ) : null}

        {short.length ? (
          <div className="flex items-start gap-3 rounded-card bg-caution-50 p-4 ring-1 ring-inset ring-caution-100" role="alert">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-caution-700" />
            <p className="text-body-sm text-caution-700">
              <span className="font-bold">Change the quantity: </span>
              {short.map((f) => `${f.name} (${f.problem})`).join(', ')}.
            </p>
          </div>
        ) : null}

        <Section padded={false}>
          <ul className="divide-y divide-ink-50">
            {lines.map((l) => (
              <CartRow key={l.code} line={l} pct={rate?.pct ?? 0} />
            ))}
          </ul>
          <Link href="/my/pharmacy/search" className="flex items-center justify-center gap-2 rounded-b-card border-t border-dashed border-ink-100 py-4 text-body-sm font-semibold text-brand-700 hover:bg-brand-50/40">
            <Plus className="size-4" />
            Add more medicines
          </Link>
        </Section>

        {rate?.active ? (
          <div className="flex items-center gap-3 rounded-card bg-white p-4 shadow-tile">
            <Crown className="size-5 shrink-0 text-gold-600" />
            <div className="min-w-0 flex-1">
              <p className="text-body-sm font-bold text-ink-900">Subscriber rate applied</p>
              {bill?.memberSaving ? <p className="text-caption text-vital-700">You saved {rupees(bill.memberSaving)}</p> : null}
            </div>
            <Badge tone="caution">KDC+ Plus</Badge>
          </div>
        ) : rate && bill && bill.subtotal > 0 ? (
          <Link href="/my/subscription" className="flex items-center gap-3 rounded-card bg-gradient-to-r from-gold-50 to-white p-4 shadow-tile ring-1 ring-inset ring-gold-200 transition-all hover:-translate-y-0.5 hover:shadow-card">
            <Crown className="size-5 shrink-0 text-gold-600" />
            <div className="min-w-0 flex-1">
              <p className="text-body-sm font-bold text-ink-900">Save on every order with KDC+ Plus</p>
              <p className="text-caption text-ink-500">Subscribers pay less on medicines, consultations and lab tests.</p>
            </div>
            <span className="text-body-sm font-semibold text-gold-700">Subscribe</span>
          </Link>
        ) : null}
      </FlowLayout>
    </>
  )
}

function CartRow({ line, pct }: { line: CartLine; pct: number }) {
  const m: MedicineView = line.item
  return (
    <li className="flex flex-wrap items-center gap-4 p-4 sm:flex-nowrap sm:px-6">
      <MedicineThumb m={m} />
      <div className="min-w-0 flex-1">
        <Link href={medicineHref(m.code)} className="block text-body-sm font-bold text-ink-900 hover:text-brand-700">
          {m.name}
        </Link>
        <p className="truncate text-caption text-ink-500">
          {m.pack} · {m.brand}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          {m.rxRequired ? <RxBadge /> : null}
          {!m.inStock ? <Badge tone="critical">Out of stock</Badge> : null}
          <PriceLine m={m} pct={pct} />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <QtyStepper value={line.qty} onChange={(n) => cart.setQty(m.code, n)} label={m.name} />
        <span className="tnum w-20 text-right text-body-sm font-bold text-ink-900">{rupees(memberPrice(priceOf(m), pct) * line.qty)}</span>
        <button type="button" onClick={() => cart.remove(m.code)} aria-label={`Remove ${m.name}`} className="grid size-8 place-items-center rounded-chip text-ink-400 hover:bg-ink-50 hover:text-critical-700">
          <X className="size-4" />
        </button>
      </div>
    </li>
  )
}
