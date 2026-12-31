'use client'
/** Pieces every pharmacy page shares: medicine tiles, the quantity stepper, the mini-cart, prices, and the rules and member rate. */
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Minus, Pill, Plus, ShoppingCart, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Badge, rupees } from '@/features/patient-portal/ui/premium'
import { DEFAULT_RULES, getPharmacyMemberRate, getPharmacyRules, memberPrice, mrpOf, pharmacyBill, priceOf, type MedicineView, type PharmacyRules } from '@/services/portal/patient-pharmacy'
import { photoSrc } from '@/services/portal/patient-consult'
import { cart, MAX_LINES, MAX_QTY, useCart, useCartStore, useQtyInCart } from './cart'

/* ---------------------------------------------------------------- shared data */

let rulesOnce: Promise<PharmacyRules> | null = null
type MemberRate = { active: boolean; pct: number; plan: string | null }
let rateOnce: { at: number; p: Promise<MemberRate> } | null = null
/** The member rate is re-read after this long (or when the tab comes back), so joining KDC+ Plus shows at once. */
const RATE_TTL_MS = 30_000
const NO_RATE: MemberRate = { active: false, pct: 0, plan: null }
const loadRate = (fresh = false) => {
  if (fresh || !rateOnce || Date.now() - rateOnce.at > RATE_TTL_MS) rateOnce = { at: Date.now(), p: getPharmacyMemberRate() }
  return rateOnce.p
}

/** The server's pharmacy rules (delivery fee, free-delivery threshold, cash/online), loaded once per visit. */
export function usePharmacyRules() {
  const [rules, setRules] = useState<PharmacyRules | null>(null)
  useEffect(() => {
    let live = true
    rulesOnce ??= getPharmacyRules().catch((e) => {
      rulesOnce = null
      throw e
    })
    rulesOnce.then((r) => live && setRules(r)).catch(() => live && setRules(DEFAULT_RULES))
    return () => {
      live = false
    }
  }, [])
  return rules
}

/** The patient's KDC+ Plus rate on medicines (0 without a membership); re-read when the tab is focused again. */
export function useMemberRate() {
  const [rate, setRate] = useState<MemberRate | null>(null)
  useEffect(() => {
    let live = true
    const read = () =>
      loadRate()
        .then((r) => live && setRate(r))
        .catch(() => live && setRate(NO_RATE))
    read()
    const onFocus = () => document.visibilityState === 'visible' && read()
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      live = false
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [])
  return rate
}

/** Forget the cached member rate (after a membership change in this tab). */
export const refreshMemberRate = () => void loadRate(true).catch(() => undefined)

/**
 * Calls `fn` every `ms` while the tab is visible (and `enabled`), once more as soon as a hidden
 * tab is shown again; nothing runs in a background tab.
 */
export function useVisibleInterval(fn: () => void, ms: number, enabled = true) {
  const latest = useRef(fn)
  useEffect(() => {
    latest.current = fn
  })
  useEffect(() => {
    if (!enabled) return
    let t: ReturnType<typeof setInterval> | null = null
    const start = () => {
      if (t === null) t = setInterval(() => latest.current(), ms)
    }
    const stop = () => {
      if (t !== null) clearInterval(t)
      t = null
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        latest.current()
        start()
      } else stop()
    }
    if (document.visibilityState === 'visible') start()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [ms, enabled])
}

export const medicineHref = (code: string) => `/my/pharmacy/medicines/${encodeURIComponent(code)}`

/* ---------------------------------------------------------------- bits */

/** The medicine's picture, or a tinted pack tile when it has none. */
export function MedicineThumb({ m, size = 'md' }: { m: Pick<MedicineView, 'photoUrl' | 'rxRequired' | 'name'>; size?: 'sm' | 'md' | 'lg' }) {
  const box = size === 'sm' ? 'size-11 rounded-[12px]' : size === 'lg' ? 'aspect-[4/3] w-full rounded-tile' : 'size-16 rounded-tile'
  const src = photoSrc(m.photoUrl)
  if (src)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" className={cn('shrink-0 bg-ink-50 object-cover', box)} />
  return (
    <span aria-hidden className={cn('flex shrink-0 items-center justify-center bg-gradient-to-br', m.rxRequired ? 'from-brand-50 to-brand-100/60 text-brand-600' : 'from-vital-50 to-vital-100/60 text-vital-600', box)}>
      <Pill className={size === 'lg' ? 'size-14' : size === 'sm' ? 'size-5' : 'size-7'} strokeWidth={1.8} />
    </span>
  )
}

export function RxBadge() {
  return <Badge tone="critical">Rx required</Badge>
}

/** Price, struck MRP and % off; with a member rate, the member price leads. */
export function PriceLine({ m, pct = 0, size = 'md' }: { m: Pick<MedicineView, 'price' | 'mrp'>; pct?: number; size?: 'md' | 'lg' }) {
  const price = priceOf(m)
  const mrp = mrpOf(m)
  const member = memberPrice(price, pct)
  const struck = member !== price ? price : mrp
  const off = mrp > 0 ? Math.round(((mrp - member) / mrp) * 100) : 0
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className={cn('tnum font-display font-extrabold text-ink-900', size === 'lg' ? 'text-[28px] leading-8' : 'text-body-lg')}>{rupees(member)}</span>
      {struck > member ? <span className={cn('tnum text-ink-300 line-through', size === 'lg' ? 'text-body' : 'text-caption')}>{rupees(struck)}</span> : null}
      {off > 0 ? <span className={cn('font-bold text-vital-700', size === 'lg' ? 'text-body-sm' : 'text-caption')}>{off}% off</span> : null}
      {member !== price ? <Badge tone="caution">Plus price</Badge> : null}
    </div>
  )
}

/** − qty + with keyboard-friendly buttons. Going below 1 removes the line when `onRemove` is given. */
export function QtyStepper({ value, onChange, max = MAX_QTY, label, size = 'md' }: { value: number; onChange: (n: number) => void; max?: number; label: string; size?: 'sm' | 'md' }) {
  const btn = cn('grid place-items-center text-brand-700 transition-colors hover:bg-brand-100 disabled:opacity-40 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-brand-600', size === 'sm' ? 'size-8' : 'size-9')
  return (
    <div className="inline-flex items-center overflow-hidden rounded-chip bg-brand-50 ring-1 ring-inset ring-brand-100" role="group" aria-label={`Quantity of ${label}`}>
      <button type="button" className={btn} onClick={() => onChange(value - 1)} aria-label={value <= 1 ? `Remove ${label}` : `One less ${label}`}>
        {value <= 1 ? <Trash2 className="size-4" /> : <Minus className="size-4" />}
      </button>
      <span className="tnum min-w-8 text-center text-body-sm font-bold text-ink-900" aria-live="polite">
        {value}
      </span>
      <button type="button" className={btn} onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`One more ${label}`}>
        <Plus className="size-4" />
      </button>
    </div>
  )
}

/** Adds to the cart and says so; false when nothing could be added (out of stock, cart full, already at the limit). */
export function addToCart(m: MedicineView, qty = 1): boolean {
  if (!m.inStock) return false
  const have = useCartStore.getState().lines.find((l) => l.code === m.code)?.qty ?? 0
  if (have >= MAX_QTY) {
    toast.error(`Up to ${MAX_QTY} of each medicine per order`, { description: `${m.name}: you already have ${MAX_QTY} in your cart.` })
    return false
  }
  if (!cart.add(m, qty)) {
    toast.error(`Up to ${MAX_LINES} different medicines per order.`)
    return false
  }
  if (have + qty > MAX_QTY) toast.warning(`Up to ${MAX_QTY} of each medicine per order`, { description: `${m.name}: ${MAX_QTY} in your cart (added ${MAX_QTY - have}).` })
  else toast.success('Added to cart', { description: m.name })
  return true
}

/** Add, or the quantity stepper once it's in the cart. */
export function CartControl({ m, size = 'md' }: { m: MedicineView; size?: 'sm' | 'md' }) {
  const qty = useQtyInCart(m.code)
  if (!m.inStock) return <span className="text-caption font-semibold text-critical-700">Out of stock</span>
  if (qty > 0) return <QtyStepper value={qty} onChange={(n) => cart.setQty(m.code, n)} label={m.name} size={size} />
  return (
    <Button size={size === 'sm' ? 'sm' : 'md'} variant="secondary" className="text-brand-700 ring-brand-200" onClick={() => addToCart(m)} aria-label={`Add ${m.name} to cart`}>
      <Plus />
      Add
    </Button>
  )
}

/** A rich medicine card: thumb, name, strength/pack, maker, Rx badge, prices, add or quantity. */
export function MedicineTile({ m, pct = 0, layout = 'grid' }: { m: MedicineView; pct?: number; layout?: 'grid' | 'row' }) {
  return (
    <article className={cn('group relative flex min-w-0 rounded-tile bg-white p-4 shadow-tile transition-all duration-150 hover:-translate-y-0.5 hover:shadow-card', layout === 'grid' ? 'flex-col gap-3' : 'items-center gap-4')}>
      <div className={cn('flex gap-3', layout === 'grid' ? 'items-start' : 'min-w-0 flex-1 items-center')}>
        <MedicineThumb m={m} />
        <div className="min-w-0 flex-1">
          <h3 className="text-body-sm leading-5 font-bold text-ink-900">
            <Link href={medicineHref(m.code)} className="line-clamp-2 after:absolute after:inset-0 after:rounded-tile hover:text-brand-700 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-brand-600">
              {m.name}
            </Link>
          </h3>
          <p className="mt-0.5 truncate text-caption text-ink-500">{m.generic}</p>
          <p className="truncate text-caption text-ink-400">
            {m.pack} · {m.brand}
          </p>
          {m.rxRequired ? <div className="mt-1.5"><RxBadge /></div> : null}
        </div>
      </div>
      <div className={cn('flex items-end justify-between gap-2', layout === 'grid' ? 'mt-auto' : 'shrink-0 flex-col items-end')}>
        <PriceLine m={m} pct={pct} />
        {/* Above the card's link overlay so it stays clickable. */}
        <div className="relative z-10 shrink-0">
          <CartControl m={m} size="sm" />
        </div>
      </div>
    </article>
  )
}

export function MedicineTileSkeleton() {
  return (
    <div className="flex flex-col gap-3 rounded-tile bg-white p-4 shadow-tile" aria-hidden>
      <div className="flex gap-3">
        <div className="size-16 animate-pulse rounded-tile bg-ink-50" />
        <div className="flex-1 space-y-2">
          <div className="h-4 w-4/5 animate-pulse rounded bg-ink-50" />
          <div className="h-3 w-3/5 animate-pulse rounded bg-ink-50" />
          <div className="h-3 w-2/5 animate-pulse rounded bg-ink-50" />
        </div>
      </div>
      <div className="flex items-end justify-between">
        <div className="h-5 w-24 animate-pulse rounded bg-ink-50" />
        <div className="h-8 w-16 animate-pulse rounded-chip bg-ink-50" />
      </div>
    </div>
  )
}

/** The mini-cart in page headers: icon, item count, link to the cart. */
export function CartButton({ onHero = false }: { onHero?: boolean }) {
  const { count, ready } = useCart()
  return (
    <Link
      href="/my/pharmacy/cart"
      className={cn(
        'relative inline-flex h-10 items-center gap-2 rounded-chip px-3.5 text-body-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-600',
        onHero ? 'bg-white/15 text-white ring-1 ring-inset ring-white/25 hover:bg-white/25' : 'bg-white text-ink-800 shadow-tile hover:bg-ink-50',
      )}
      aria-label={ready && count ? `Cart, ${count} ${count === 1 ? 'item' : 'items'}` : 'Cart'}
    >
      <ShoppingCart className="size-4" />
      Cart
      {ready && count > 0 ? <span className="tnum grid h-5 min-w-5 place-items-center rounded-full bg-critical-600 px-1 text-micro font-bold text-white">{count}</span> : null}
    </Link>
  )
}

/** Once something is in the cart: what's in it and the way to it, without going back (the app's CartBar). */
export function CartBar() {
  const { lines, count, ready } = useCart()
  const rate = useMemberRate()
  if (!ready || !count) return null
  // The member saving is rounded once on the subtotal, as the server charges it (not per unit).
  const subtotal = lines.reduce((t, l) => t + priceOf(l.item) * l.qty, 0)
  const total = pharmacyBill(subtotal, rate?.pct ?? 0, { deliveryFee: 0, freeDeliveryAbove: 0 }).total
  return (
    <div className="sticky bottom-4 z-20 mt-6 flex items-center gap-4 rounded-card bg-ink-900 px-5 py-3.5 text-white shadow-lift">
      <div className="min-w-0 flex-1">
        <p className="text-caption text-white/70">
          {count} {count === 1 ? 'item' : 'items'} in your cart
        </p>
        <p className="tnum font-display text-title-sm font-bold">{rupees(total)}</p>
      </div>
      <Button asChild size="lg" className="shadow-cta">
        <Link href="/my/pharmacy/cart">
          <ShoppingCart />
          View cart
        </Link>
      </Button>
    </div>
  )
}
