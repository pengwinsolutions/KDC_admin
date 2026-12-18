'use client'
/** Pharmacy home (the app's PharmacyHomeScreen): search, upload a prescription, reorder, categories, frequently bought. */
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { BadgeIndianRupee, CheckCircle2, ChevronRight, FileText, Loader2, MapPin, MapPinOff, Package, Pill, Search, ShieldCheck, Truck, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { date } from '@/lib/format'
import { PageHero, Section, Tile, rupees } from '@/features/patient-portal/ui/premium'
import { checkServiceable, listMedicineCategories, memberPrice, PINCODE_RE, priceOf, searchMedicines, type Serviceability } from '@/services/portal/patient-pharmacy'
import { getPrescription } from '@/services/portal/patient'
import { activePrescriptions, kdcRx, orderPrescription, prescribedMedicines } from './prescribed'
import { cart, useCartStore } from './cart'
import { CartBar, CartButton, MedicineThumb, MedicineTile, MedicineTileSkeleton, useMemberRate, usePharmacyRules } from './parts'

const loadPopular = () => searchMedicines({ limit: 8 })

/** The latest KDC+ prescription and its medicines in the catalogue. */
async function loadReorder() {
  const [latest] = await activePrescriptions()
  if (!latest) return null
  const meds = await prescribedMedicines(latest)
  return meds.length ? { rx: latest, meds } : null
}

export function PharmacyHomeScreen() {
  const router = useRouter()
  const [text, setText] = useState('')
  const categories = useResource(listMedicineCategories)
  const popular = useResource(loadPopular)
  const reorder = useResource(loadReorder)
  const rate = useMemberRate()
  const rules = usePharmacyRules()
  const pct = rate?.pct ?? 0
  const [adding, setAdding] = useState(false)
  const rxCode = useSearchParams().get('rx')
  const reordering = useRef<string | null>(null)

  // /my/pharmacy?rx=CODE (links from prescriptions, notifications, the timeline): that prescription's medicines go in the cart.
  useEffect(() => {
    if (!rxCode || reordering.current === rxCode) return
    reordering.current = rxCode
    getPrescription(rxCode)
      .then(async (p) => {
        if (!p.active) {
          toast.error('This prescription has expired. Upload a current one to order these medicines.')
          router.replace('/my/pharmacy')
          return
        }
        const found = await orderPrescription(p)
        if (found) toast.success(`${found} ${found === 1 ? 'medicine' : 'medicines'} from your prescription added`)
        else toast.message('None of these medicines are sold on KDC+ right now.')
        router.replace(found ? '/my/pharmacy/cart' : '/my/pharmacy')
      })
      .catch((e) => {
        toast.error(errorText(e))
        router.replace('/my/pharmacy')
      })
  }, [rxCode, router])

  const search = (e: React.FormEvent) => {
    e.preventDefault()
    router.push(`/my/pharmacy/search${text.trim() ? `?q=${encodeURIComponent(text.trim())}` : ''}`)
  }

  const addAll = () => {
    if (!reorder.data || adding) return
    setAdding(true)
    try {
      const kept = useCartStore.getState().rx?.source === 'upload'
      cart.addPrescribed(reorder.data.meds, kdcRx(reorder.data.rx))
      if (kept) toast.message('Added to your cart', { description: 'Your uploaded prescription stays attached to this order.' })
      router.push('/my/pharmacy/cart')
    } catch (e) {
      toast.error(errorText(e))
      setAdding(false)
    }
  }

  if (rxCode)
    return (
      <div className="flex flex-col items-center rounded-card bg-white px-6 py-16 text-center shadow-card" role="status" aria-busy>
        <Loader2 className="size-8 animate-spin text-vital-600" />
        <p className="mt-4 font-display text-title-sm font-bold text-ink-900">Adding your prescription to the cart…</p>
        <p className="mt-1 text-body-sm text-ink-500">Finding each medicine in our catalogue.</p>
      </div>
    )

  return (
    <div className="space-y-6">
      <PageHero
        tone="vital"
        eyebrow="Pharmacy"
        title="Medicines made simple"
        subtitle={rules?.pickup ? 'Genuine medicines, collected from a partner pharmacy near you.' : 'Genuine medicines, delivered to your door.'}
        aside={<CartButton onHero />}
      >
        <form onSubmit={search} role="search" className="flex max-w-2xl gap-2">
          <label htmlFor="pharmacy-search" className="sr-only">
            Search medicines
          </label>
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink-400" aria-hidden />
            <input
              id="pharmacy-search"
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Search medicines, e.g. Dolo 650 or paracetamol"
              className="h-12 w-full rounded-ctl bg-white pr-4 pl-12 text-body text-ink-900 shadow-card outline-none placeholder:text-ink-400 focus:ring-2 focus:ring-white/70"
              autoComplete="off"
            />
          </div>
          <Button type="submit" size="lg" className="h-12 bg-ink-900 px-6 hover:bg-ink-800">
            Search
          </Button>
        </form>
      </PageHero>

      {rules && !rules.ordering ? (
        <p role="status" className="rounded-card bg-caution-50 px-5 py-4 text-body-sm font-medium text-caution-700 ring-1 ring-inset ring-caution-100">
          Medicine ordering is paused right now. You can still browse; please check back soon.
        </p>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        {/* Upload prescription: the primary pharmacy action. */}
        <Link
          href="/my/pharmacy/prescription"
          className="group relative flex items-center gap-4 overflow-hidden rounded-card bg-brand-900 p-5 text-white shadow-card transition-all hover:-translate-y-0.5 hover:shadow-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 sm:p-6"
        >
          <span className="grid size-14 shrink-0 place-items-center rounded-tile bg-white/15 ring-1 ring-inset ring-white/20">
            <Upload className="size-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-title-sm font-bold">Upload prescription</span>
            <span className="mt-0.5 block text-body-sm text-white/70">Our pharmacist reviews it within 15 minutes</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-white/60 transition-transform group-hover:translate-x-0.5" />
        </Link>
        <div className="grid grid-cols-3 gap-3">
          {[
            { Icon: ShieldCheck, label: '100% genuine' },
            rules?.pickup ? { Icon: MapPin, label: 'Store pickup' } : { Icon: Truck, label: 'Same-day delivery' },
            { Icon: BadgeIndianRupee, label: 'Up to 25% off' },
          ].map((a) => (
            <div key={a.label} className="flex flex-col items-center justify-center gap-2 rounded-tile bg-white px-2 py-4 text-center shadow-tile">
              <a.Icon className="size-5 text-vital-600" />
              <span className="text-caption font-semibold text-ink-700">{a.label}</span>
            </div>
          ))}
        </div>
      </div>

      {rules?.pickup ? null : <DeliveryCheck />}

      {reorder.data ? (
        <Section title="Reorder from your prescription" description={[reorder.data.rx.doctor.name, reorder.data.rx.issuedAt ? date(reorder.data.rx.issuedAt) : null].filter(Boolean).join(' · ')} padded={false}>
          <ul className="divide-y divide-ink-50 px-5 sm:px-6">
            {reorder.data.meds.map((m) => (
              <li key={m.code} className="flex items-center gap-3 py-3">
                <MedicineThumb m={m} size="sm" />
                <span className="min-w-0 flex-1">
                  <Link href={`/my/pharmacy/medicines/${encodeURIComponent(m.code)}`} className="block truncate text-body-sm font-semibold text-ink-900 hover:text-brand-700">
                    {m.name}
                  </Link>
                  <span className="block truncate text-caption text-ink-400">{m.generic}</span>
                </span>
                <span className="tnum shrink-0 text-body-sm font-bold text-ink-900">{rupees(memberPrice(priceOf(m), pct))}</span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={addAll}
            disabled={adding}
            className="flex w-full items-center justify-between rounded-b-card border-t border-ink-100 bg-brand-50/60 px-5 py-3.5 text-body-sm font-bold text-brand-700 transition-colors hover:bg-brand-50 disabled:opacity-60 sm:px-6"
          >
            <span>Add all {reorder.data.meds.length} to cart</span>
            <span className="tnum">{rupees(reorder.data.meds.reduce((t, m) => t + memberPrice(priceOf(m), pct), 0))}</span>
          </button>
        </Section>
      ) : null}

      <section aria-labelledby="cats">
        <div className="mb-3 flex items-end justify-between">
          <h2 id="cats" className="font-display text-title-sm font-bold text-ink-900">
            Shop by category
          </h2>
          <Link href="/my/pharmacy/search" className="text-body-sm font-semibold text-brand-700 hover:underline">
            See all
          </Link>
        </div>
        {categories.error ? (
          <p className="text-body-sm text-critical-700" role="alert">
            {categories.error}{' '}
            <button type="button" className="font-semibold underline" onClick={categories.reload}>
              Try again
            </button>
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {categories.loading
              ? Array.from({ length: 10 }, (_, i) => <div key={i} className="h-[68px] animate-pulse rounded-tile bg-white shadow-tile" />)
              : (categories.data ?? []).map((c) => (
                  <Tile key={c.slug} href={`/my/pharmacy/search?category=${encodeURIComponent(c.slug)}`} className="flex items-center gap-3 p-3.5">
                    <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-vital-50 text-vital-600">
                      <Pill className="size-5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-body-sm font-bold text-ink-900">{c.name}</span>
                      <span className="block text-caption text-ink-400">
                        {c.items} {c.items === 1 ? 'product' : 'products'}
                      </span>
                    </span>
                  </Tile>
                ))}
          </div>
        )}
      </section>

      <section aria-labelledby="popular">
        <div className="mb-3 flex items-end justify-between">
          <h2 id="popular" className="font-display text-title-sm font-bold text-ink-900">
            Frequently bought
          </h2>
          <Link href="/my/pharmacy/search" className="text-body-sm font-semibold text-brand-700 hover:underline">
            See all
          </Link>
        </div>
        {popular.error ? (
          <p className="text-body-sm text-critical-700" role="alert">
            {popular.error}{' '}
            <button type="button" className="font-semibold underline" onClick={popular.reload}>
              Try again
            </button>
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {popular.loading ? Array.from({ length: 8 }, (_, i) => <MedicineTileSkeleton key={i} />) : (popular.data?.rows ?? []).map((m) => <MedicineTile key={m.code} m={m} pct={pct} />)}
          </div>
        )}
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        <Tile href="/my/orders" className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-brand-50 text-brand-600">
            <Package className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-body-sm font-bold text-ink-900">Your orders</span>
            <span className="block text-caption text-ink-500">Track deliveries and download invoices</span>
          </span>
          <ChevronRight className="size-4 text-ink-300" />
        </Tile>
        <Tile href="/my/prescriptions" className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-vital-50 text-vital-600">
            <FileText className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-body-sm font-bold text-ink-900">Your prescriptions</span>
            <span className="block text-caption text-ink-500">Order straight from a KDC+ prescription</span>
          </span>
          <ChevronRight className="size-4 text-ink-300" />
        </Tile>
      </div>

      <CartBar />
    </div>
  )
}

/** "Check delivery to your pincode" (GET /public/pharmacy/serviceable): before the patient fills a cart. */
function DeliveryCheck() {
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Serviceability | null>(null)
  const [error, setError] = useState<string | null>(null)
  const check = async (e: React.FormEvent) => {
    e.preventDefault()
    const p = pin.trim()
    setResult(null)
    if (!PINCODE_RE.test(p)) return setError('Enter a 6-digit pincode.')
    setError(null)
    setBusy(true)
    try {
      setResult(await checkServiceable(p))
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Section title="Check delivery to your pincode" description="See whether our partner pharmacies deliver medicines to you.">
      <form onSubmit={check} className="flex max-w-md gap-2">
        <label htmlFor="pharmacy-pincode" className="sr-only">
          Pincode
        </label>
        <input
          id="pharmacy-pincode"
          inputMode="numeric"
          maxLength={6}
          value={pin}
          onChange={(e) => {
            setPin(e.target.value.replace(/\D/g, '').slice(0, 6))
            setResult(null)
            setError(null)
          }}
          placeholder="e.g. 500034"
          className="h-11 w-full min-w-0 flex-1 rounded-ctl bg-white px-4 text-body text-ink-900 ring-1 ring-inset ring-ink-100 outline-none placeholder:text-ink-400 focus:ring-2 focus:ring-brand-600"
          autoComplete="postal-code"
        />
        <Button type="submit" size="lg" variant="secondary" disabled={busy} aria-busy={busy}>
          {busy ? <Loader2 className="animate-spin" /> : null}
          Check
        </Button>
      </form>
      <div aria-live="polite">
        {error ? <p className="mt-3 text-body-sm text-critical-700">{error}</p> : null}
        {result ? (
          result.serviceable ? (
            <p className="mt-3 flex items-center gap-2 text-body-sm font-medium text-vital-700">
              <CheckCircle2 className="size-4 shrink-0" />
              We deliver medicines to {result.pincode}.
            </p>
          ) : (
            <p className="mt-3 flex items-start gap-2 text-body-sm font-medium text-critical-700">
              <MapPinOff className="mt-0.5 size-4 shrink-0" />
              <span>{result.message}</span>
            </p>
          )
        ) : null}
      </div>
    </Section>
  )
}
