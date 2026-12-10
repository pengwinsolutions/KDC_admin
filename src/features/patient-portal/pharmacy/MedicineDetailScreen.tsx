'use client'
/** A medicine's page (the app's MedicineDetailScreen): price, stock, Rx rule, about, key information, side effects, add to cart. */
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { AlertTriangle, Info, SearchX, ShoppingCart, Truck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { Badge, EmptyState, PageHeader, Section } from '@/features/patient-portal/ui/premium'
import { getMedicine, searchMedicines, type MedicineView } from '@/services/portal/patient-pharmacy'
import { addToCart, CartButton, MedicineThumb, MedicineTile, PriceLine, QtyStepper, RxBadge, useMemberRate } from './parts'
import { useQtyInCart } from './cart'

type Med = Pick<MedicineView, 'name' | 'pack' | 'strength' | 'salts'>
const STRENGTH = /\d+(?:\.\d+)?\s*(?:mg|mcg|µg|g|ml|iu|%)(?:\s*\/\s*\d*(?:\.\d+)?\s*ml)?/gi
const FORMS = ['tablet', 'capsule', 'syrup', 'suspension', 'injection', 'cream', 'ointment', 'gel', 'drops', 'inhaler', 'powder', 'lotion', 'spray', 'solution']
/** "500mg", from the strength field or, failing that, the name ("Calpol 120 mg/5 ml" → "120mg/5ml"); null when unknown. */
const strengthOf = (m: Med) => {
  const raw = m.strength?.trim() || (m.name.match(STRENGTH) ?? []).join('+')
  return raw ? raw.toLowerCase().replace(/\s+/g, '').replace('µg', 'mcg') : null
}
const formOf = (m: Med) => {
  const t = `${m.name} ${m.pack}`.toLowerCase()
  return FORMS.find((f) => t.includes(f)) ?? null
}
const saltsKey = (m: Med) => m.salts.map((s) => s.trim().toLowerCase()).sort().join('|')
/** A true substitute: the same salts and the same strength (both known), and the same form when both are known. */
const sameComposition = (a: Med, b: Med) => {
  if (saltsKey(a) !== saltsKey(b)) return false
  const sa = strengthOf(a)
  if (!sa || sa !== strengthOf(b)) return false
  const fa = formOf(a)
  const fb = formOf(b)
  return !fa || !fb || fa === fb
}

export function MedicineDetailScreen({ code }: { code: string }) {
  const router = useRouter()
  const load = useCallback(() => getMedicine(code), [code])
  const res = useResource(load, code)
  const m = res.data
  const loadSimilar = useCallback(async () => {
    if (!m?.salts.length) return []
    if (!strengthOf(m)) return []
    const page = await searchMedicines({ text: m.salts[0], limit: 24 })
    return page.rows.filter((x) => x.code !== m.code && sameComposition(m, x)).slice(0, 4)
  }, [m])
  const similar = useResource(loadSimilar, m?.code ?? '')
  const rate = useMemberRate()
  const [qty, setQty] = useState(1)
  const inCart = useQtyInCart(code)

  if (res.error)
    return (
      <>
        <PageHeader title="Medicine" back={{ href: '/my/pharmacy/search', label: 'Search medicines' }} />
        {res.errorStatus === 404 ? (
          <EmptyState
            icon={<SearchX />}
            title="This medicine isn’t available"
            body="It may have been discontinued or the link is wrong. Search for it, or for another medicine with the same composition."
            action={
              <Button asChild size="lg" className="shadow-cta">
                <Link href="/my/pharmacy/search">Search medicines</Link>
              </Button>
            }
          />
        ) : (
          <EmptyState icon={<Info />} title="We couldn’t load this medicine" body={res.error} action={<Button variant="secondary" onClick={res.reload}>Try again</Button>} />
        )}
      </>
    )

  if (!m)
    return (
      <div aria-busy>
        <div className="mb-5 h-14 w-72 animate-pulse rounded bg-white" />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="h-[420px] animate-pulse rounded-card bg-white shadow-card" />
          <div className="h-[300px] animate-pulse rounded-card bg-white shadow-card" />
        </div>
      </div>
    )

  const add = () => {
    // Stays here when nothing could be added (cart full, already at the limit), so the message makes sense.
    if (addToCart(m, qty)) router.push('/my/pharmacy/cart')
  }

  return (
    <>
      <PageHeader title={m.name} subtitle={`${m.generic} · By ${m.brand}`} back={{ href: '/my/pharmacy/search', label: 'Search medicines' }} badge={m.rxRequired ? <RxBadge /> : null} actions={<CartButton />} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="min-w-0 space-y-5">
          <Section>
            <div className="grid gap-6 sm:grid-cols-[220px_minmax(0,1fr)]">
              <MedicineThumb m={m} size="lg" />
              <dl className="grid content-start gap-x-6 gap-y-4 sm:grid-cols-2">
                {[
                  ['Composition', m.generic],
                  ['Manufacturer', m.brand],
                  ['Pack', m.pack],
                  ['Strength', m.strength ?? '—'],
                  ['Category', m.category?.name ?? '—'],
                  ['Prescription', m.rxRequired ? 'Required' : 'Not needed'],
                ].map(([k, v]) => (
                  <div key={k} className="min-w-0">
                    <dt className="text-caption text-ink-400">{k}</dt>
                    <dd className="mt-0.5 text-body-sm font-medium text-ink-800">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </Section>

          {m.rxRequired ? (
            <div className="flex gap-3 rounded-card bg-caution-50 p-5 ring-1 ring-inset ring-caution-100" role="note">
              <Info className="mt-0.5 size-5 shrink-0 text-caution-700" />
              <div>
                <p className="text-body-sm font-bold text-caution-700">Prescription required</p>
                <p className="mt-0.5 text-body-sm text-caution-700/90">This is a scheduled medicine. Upload a valid prescription at checkout; our pharmacist will verify it before dispatch.</p>
              </div>
            </div>
          ) : null}

          <Section title="About this medicine">
            <p className="text-body leading-7 text-ink-600">{m.about || `${m.generic}. ${m.pack}, by ${m.brand}.`}</p>
          </Section>

          {m.sideEffects.length ? (
            <Section title="Common side effects">
              <div className="flex flex-wrap gap-2">
                {m.sideEffects.map((s) => (
                  <Badge key={s}>{s}</Badge>
                ))}
              </div>
              <p className="mt-4 text-caption leading-5 text-ink-400">This information is for guidance only and does not replace medical advice. Speak to your doctor before changing any medication.</p>
            </Section>
          ) : (
            <p className="px-1 text-caption leading-5 text-ink-400">This information is for guidance only and does not replace medical advice. Speak to your doctor before changing any medication.</p>
          )}

          {similar.data?.length ? (
            <section aria-labelledby="similar">
              <h2 id="similar" className="mb-3 font-display text-title-sm font-bold text-ink-900">
                Same composition
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {similar.data.map((x) => (
                  <MedicineTile key={x.code} m={x} pct={rate?.pct ?? 0} />
                ))}
              </div>
            </section>
          ) : null}
        </div>

        <aside className="lg:sticky lg:top-20">
          <div className="rounded-card bg-white p-5 shadow-card">
            <PriceLine m={m} pct={rate?.pct ?? 0} size="lg" />
            <p className="mt-1 text-caption text-ink-400">Inclusive of all taxes · MRP printed on the pack</p>
            <div className="mt-4">
              <Badge tone={m.inStock ? 'vital' : 'critical'} dot>
                {m.inStock ? 'In stock' : 'Out of stock'}
              </Badge>
            </div>
            <div className={`mt-4 flex items-center gap-2 rounded-tile px-3.5 py-2.5 text-body-sm font-semibold ${m.inStock ? 'bg-vital-50 text-vital-700' : 'bg-caution-50 text-caution-700 ring-1 ring-inset ring-caution-100'}`}>
              {m.inStock ? <Truck className="size-4 shrink-0" /> : <AlertTriangle className="size-4 shrink-0" />}
              {m.inStock ? 'In stock · choose a delivery slot at checkout' : 'Out of stock right now · check back soon or pick one with the same composition'}
            </div>
            {inCart ? (
              <p className="mt-4 text-body-sm text-ink-600">
                {inCart} already in your cart ·{' '}
                <Link href="/my/pharmacy/cart" className="font-semibold text-brand-700 hover:underline">
                  View cart
                </Link>
              </p>
            ) : null}
            <div className="mt-5 flex items-center gap-3">
              <QtyStepper value={qty} onChange={(n) => setQty(Math.max(1, n))} label={m.name} />
              <Button size="lg" className="flex-1 shadow-cta" disabled={!m.inStock} onClick={add}>
                <ShoppingCart />
                Add to cart
              </Button>
            </div>
          </div>
        </aside>
      </div>
    </>
  )
}
