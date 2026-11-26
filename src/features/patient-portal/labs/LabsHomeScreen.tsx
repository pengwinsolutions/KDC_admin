'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { ArrowRight, CalendarClock, Clock, FlaskConical, Home, Search, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/data/primitives'
import { useResource } from '@/hooks/useResource'
import { num } from '@/services/portal/patient'
import { bookingTitle, listLabBookings, listTestCategories, paramsText, searchTests, slotText, startsFrom, type LabTest } from '@/services/portal/patient-labs'
import { Badge, PageHero, Section, Tile } from '../ui/premium'
import { useCartHydration } from './cart'
import { useMemberRate, usePatientPlace } from './place'
import { BookingBadge } from './status'
import { CartBar, CATEGORY_ICON, LabsTabs, offPct, Price, TestCard, TestCardSkeleton } from './ui'

const loadCatalogue = async (city: string | null) => {
  const [categories, tests, packages] = await Promise.all([listTestCategories(), searchTests({ limit: 6, city }), searchTests({ category: 'full-body-checkup', limit: 4, city })])
  return { categories: categories.filter((c) => c.tests > 0), tests: tests.rows, packages: packages.rows.length ? packages.rows : tests.rows.slice(0, 4) }
}
const loadActive = () => listLabBookings('active')

/** The app's diagnostics home: search, categories, health packages, frequently booked tests. */
export function LabsHomeScreen() {
  useCartHydration()
  const router = useRouter()
  const [text, setText] = useState('')
  const place = usePatientPlace()
  // Prices ("Starts from") are the cheapest lab in the patient's city, so wait for it.
  const fetchCatalogue = useCallback(() => (place ? loadCatalogue(place.city) : new Promise<never>(() => undefined)), [place])
  const cat = useResource(fetchCatalogue, place ? (place.city ?? '-') : '')
  const active = useResource(loadActive)
  const upcoming = (active.data ?? []).filter((b) => b.status !== 'pending_payment' || b.paymentRequired).slice(0, 3)

  return (
    <div className="space-y-5">
      <LabsTabs />
      <PageHero
        eyebrow="Lab tests"
        title="Diagnostics made simple"
        subtitle="NABL-accredited labs, sample collected at home."
        aside={
          <div className="hidden gap-2 lg:grid">
            {[
              { Icon: ShieldCheck, label: 'NABL accredited' },
              { Icon: Clock, label: 'Reports in 12 hrs' },
              { Icon: Home, label: 'Home sample collection' },
            ].map(({ Icon, label }) => (
              <span key={label} className="flex items-center gap-2 rounded-chip bg-white/10 px-3 py-2 text-body-sm font-medium ring-1 ring-white/15">
                <Icon className="size-4" aria-hidden />
                {label}
              </span>
            ))}
          </div>
        }
      >
        <form
          role="search"
          className="flex max-w-2xl gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            router.push(`/my/lab-tests/search${text.trim() ? `?q=${encodeURIComponent(text.trim())}` : ''}`)
          }}
        >
          <label className="relative flex-1">
            <span className="sr-only">Search tests</span>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search tests, e.g. CBC, thyroid, vitamin D" className="h-12 w-full rounded-ctl bg-white pr-3 pl-10 text-body text-ink-900 shadow-tile outline-none placeholder:text-ink-300 focus:ring-2 focus:ring-white/60" />
          </label>
          <Button type="submit" size="lg" className="h-12 bg-white text-brand-800 shadow-cta hover:bg-brand-50">
            Search
          </Button>
        </form>
      </PageHero>

      {upcoming.length ? (
        <Section title="Your upcoming collections" action={<Link href="/my/lab-tests/bookings" className="text-body-sm font-semibold text-brand-700 hover:underline">All bookings</Link>}>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {upcoming.map((b) => (
              <Tile key={b.code} href={`/my/lab-tests/bookings/${encodeURIComponent(b.code)}`}>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-display text-body font-bold text-ink-900">{bookingTitle(b)}</p>
                  <BookingBadge b={b} />
                </div>
                <p className="mt-1 flex items-center gap-1.5 text-caption text-ink-500">
                  <CalendarClock className="size-3.5" aria-hidden />
                  {slotText(b)}
                </p>
                {b.collectionCode && !b.missed ? (
                  <p className="mt-2 text-caption text-ink-500">
                    Collection code <span className="tnum font-display text-body font-extrabold tracking-[0.2em] text-ink-900">{b.collectionCode}</span>
                  </p>
                ) : null}
              </Tile>
            ))}
          </div>
        </Section>
      ) : null}

      {cat.error ? (
        <Section>
          <ErrorState message={cat.error} onRetry={cat.reload} />
        </Section>
      ) : (
        <>
          <Section title="Popular categories">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {cat.data
                ? cat.data.categories.map((c) => {
                    const Icon = CATEGORY_ICON[c.name] ?? FlaskConical
                    return (
                      <Tile key={c.slug} href={`/my/lab-tests/search?category=${encodeURIComponent(c.slug)}`} className="flex flex-col items-center gap-2 py-5 text-center">
                        <span className="grid size-11 place-items-center rounded-tile bg-brand-50 text-brand-600 transition-colors group-hover:bg-brand-600 group-hover:text-white">
                          <Icon className="size-5" />
                        </span>
                        <span className="text-body-sm font-semibold text-ink-900">{c.name}</span>
                        <span className="text-caption text-ink-400">
                          {c.tests} {c.tests === 1 ? 'test' : 'tests'}
                        </span>
                      </Tile>
                    )
                  })
                : Array.from({ length: 6 }, (_, i) => <div key={i} className="h-[126px] animate-pulse rounded-tile bg-ink-50" />)}
            </div>
          </Section>

          <Section title="Health packages" description="Comprehensive screening" action={<Link href="/my/lab-tests/search?category=full-body-checkup" className="text-body-sm font-semibold text-brand-700 hover:underline">See all</Link>}>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {cat.data ? cat.data.packages.map((t) => <PackageTile key={t.code} test={t} />) : Array.from({ length: 4 }, (_, i) => <div key={i} className="h-[168px] animate-pulse rounded-tile bg-ink-50" />)}
            </div>
          </Section>

          <Section title="Frequently booked tests" action={<Link href="/my/lab-tests/search" className="inline-flex items-center gap-1 text-body-sm font-semibold text-brand-700 hover:underline">See all <ArrowRight className="size-3.5" /></Link>}>
            <div className="space-y-3">{cat.data ? cat.data.tests.map((t) => <TestCard key={t.code} test={t} />) : [0, 1, 2].map((i) => <TestCardSkeleton key={i} />)}</div>
          </Section>
        </>
      )}
      <CartBar />
    </div>
  )
}

function PackageTile({ test }: { test: LabTest }) {
  const off = offPct(test)
  const pct = useMemberRate()
  return (
    <Tile href={`/my/lab-tests/tests/${encodeURIComponent(test.code)}`} className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-2">
        <span className="grid size-10 place-items-center rounded-tile bg-brand-50 text-brand-600">
          <FlaskConical className="size-5" aria-hidden />
        </span>
        {off > 0 ? <Badge tone="vital">{off}% off</Badge> : null}
      </div>
      <p className="mt-3 font-display text-body font-bold text-ink-900">{test.shortName || test.name}</p>
      <p className="mt-0.5 text-caption text-ink-500">{paramsText(test.parameters)}</p>
      <div className="mt-auto border-t border-ink-100 pt-3">
        <p className="text-micro text-ink-400">Starts from</p>
        <Price amount={startsFrom(test)} mrp={num(test.mrp)} pct={pct} size="font-display text-title-sm font-extrabold" />
      </div>
    </Tile>
  )
}
