'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback } from 'react'
import { Activity, Check, Clock, Droplets, Droplet, FlaskConical, HeartPulse, Home, Microscope, Plus, ScanLine, ShieldCheck, Sparkles, Stethoscope, Thermometer, UtensilsCrossed, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { cn } from '@/lib/utils'
import { num } from '@/services/portal/patient'
import { labsNear, memberPrice, needsFasting, paramsText, reportTime, sampleText, startsFrom, type LabTest } from '@/services/portal/patient-labs'
import { rupees } from '../ui/premium'
import { bookHref, MAX_TESTS, useLabCart } from './cart'
import { useMemberRate, usePatientPlace } from './place'

export const CATEGORY_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  'Full Body Checkup': Stethoscope,
  Diabetes: Droplet,
  Thyroid: Activity,
  Vitamin: FlaskConical,
  Cardiac: HeartPulse,
  Liver: Microscope,
  Kidney: Microscope,
  'Women’s Health': Activity,
  Imaging: ScanLine,
  'Infection & Fever': Thermometer,
  'Allergy & Immunity': ShieldCheck,
}

/** Off the MRP at the "Starts from" price. */
export const offPct = (t: Pick<LabTest, 'mrp' | 'price' | 'fromPrice'>) => {
  const mrp = num(t.mrp)
  return mrp > 0 ? Math.max(0, Math.round(((mrp - startsFrom(t)) / mrp) * 100)) : 0
}

/** The app's gold "Plus" tag next to a member price. */
export function PlusTag() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-[6px] bg-gold-50 px-1.5 py-0.5 text-[10px] font-bold tracking-[0.08em] text-gold-700 uppercase ring-1 ring-gold-200 ring-inset">
      <Sparkles className="size-2.5" aria-hidden />
      Plus
    </span>
  )
}

/**
 * A price, at the member rate for KDC+ Plus members (struck-through list price and the
 * Plus tag, as the app shows it). `size`: the main figure's text classes.
 */
export function Price({ amount, mrp, pct, size = 'text-body font-bold', className }: { amount: number; mrp?: number; pct: number | null; size?: string; className?: string }) {
  const member = memberPrice(amount, pct ?? 0)
  const struck = member !== amount ? amount : mrp && mrp > amount ? mrp : null
  return (
    <span className={cn('inline-flex flex-wrap items-baseline gap-x-1.5', className)}>
      <span className={cn('tnum text-ink-900', size)}>{rupees(member)}</span>
      {struck ? <span className="tnum text-caption font-normal text-ink-300 line-through">{rupees(struck)}</span> : null}
      {member !== amount ? <PlusTag /> : null}
    </span>
  )
}

/** Lab tests pages: browse and book, or the bookings already made. */
export function LabsTabs() {
  const path = usePathname()
  const tabs = [
    { href: '/my/lab-tests', label: 'Book a test', on: !path.startsWith('/my/lab-tests/bookings') },
    { href: '/my/lab-tests/bookings', label: 'My bookings', on: path.startsWith('/my/lab-tests/bookings') },
    { href: '/my/reports', label: 'Lab reports', on: false },
  ]
  return (
    <nav aria-label="Lab tests" className="mb-4 flex gap-1 border-b border-ink-100">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.on ? 'page' : undefined} className={cn('-mb-px border-b-2 px-3 py-2 text-body-sm font-medium transition-colors', t.on ? 'border-brand-600 text-brand-700' : 'border-transparent text-ink-500 hover:text-ink-800')}>
          {t.label}
        </Link>
      ))}
    </nav>
  )
}

export function Fact({ icon: Icon, children, tone = 'ink' }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode; tone?: 'ink' | 'caution' | 'vital' }) {
  return (
    <span className={cn('inline-flex items-center gap-1 text-caption', tone === 'caution' ? 'text-caution-700' : tone === 'vital' ? 'text-vital-700' : 'text-ink-500')}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {children}
    </span>
  )
}

/** Adds a test to the booking, or takes it out. */
export function AddButton({ test, size = 'sm', className }: { test: LabTest; size?: 'sm' | 'md'; className?: string }) {
  const on = useLabCart((s) => s.tests.some((x) => x.code === test.code))
  const full = useLabCart((s) => s.tests.length >= MAX_TESTS)
  const toggle = useLabCart((s) => s.toggle)
  return (
    <Button size={size} variant={on ? 'secondary' : 'primary'} aria-pressed={on} disabled={!on && full} title={!on && full ? `Up to ${MAX_TESTS} tests in one booking` : undefined} onClick={() => toggle(test)} className={className}>
      {on ? <Check /> : <Plus />}
      {on ? 'Added' : 'Add'}
    </Button>
  )
}

export function TestCard({ test }: { test: LabTest }) {
  const off = offPct(test)
  const pct = useMemberRate()
  const href = `/my/lab-tests/tests/${encodeURIComponent(test.code)}`
  return (
    <article className="flex flex-col gap-3 rounded-tile bg-white p-5 shadow-tile transition-all duration-150 hover:-translate-y-0.5 hover:shadow-card sm:flex-row sm:items-center">
      <span className="grid size-10 shrink-0 place-items-center rounded-tile bg-brand-50 text-brand-600" aria-hidden>
        <FlaskConical className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="font-display text-body font-bold text-ink-900">
          <Link href={href} className="hover:text-brand-700 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600">
            {test.name}
          </Link>
        </h3>
        <p className="text-caption text-ink-500">
          {paramsText(test.parameters)}
          {test.category ? ` · ${test.category.name}` : ''}
        </p>
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
          <Fact icon={UtensilsCrossed} tone={needsFasting(test) ? 'caution' : 'ink'}>
            {needsFasting(test) ? `${test.fasting} fasting` : 'No fasting'}
          </Fact>
          <Fact icon={Droplets}>{sampleText(test.sampleTypes)}</Fact>
          <Fact icon={Clock}>Report in {reportTime(test.reportHours)}</Fact>
          {test.homeCollection ? (
            <Fact icon={Home} tone="vital">
              Home collection
            </Fact>
          ) : (
            <Fact icon={Microscope}>Lab visit only</Fact>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-4 sm:justify-end">
        <div className="text-right">
          <p className="text-micro text-ink-400">Starts from</p>
          <Price amount={startsFrom(test)} mrp={num(test.mrp)} pct={pct} className="justify-end" />
          {off > 0 && !pct ? <p className="text-caption font-semibold text-vital-700">{off}% off</p> : null}
        </div>
        <div className="flex gap-2">
          <Button asChild size="sm" variant="ghost">
            <Link href={href}>Details</Link>
          </Button>
          <AddButton test={test} />
        </div>
      </div>
    </article>
  )
}

/** The chosen tests, kept at the bottom of catalogue pages, with the way into the booking. */
export function CartBar() {
  const tests = useLabCart((s) => s.tests)
  const remove = useLabCart((s) => s.remove)
  const place = usePatientPlace()
  const codes = tests.map((t) => t.code).join(',')
  // "Starts from": the cheapest single lab serving the patient that offers all of them (the booking's lab list).
  const loadFrom = useCallback(async () => {
    if (!codes || !place) return null
    const { labs } = await labsNear({ tests: codes.split(','), city: place.city })
    return labs.length ? Math.min(...labs.map((l) => num(l.price))) : null
  }, [codes, place])
  const cheapest = useResource(loadFrom, `${codes}|${place?.city ?? ''}`)
  if (!tests.length) return null
  const from = cheapest.data ?? (cheapest.loading ? null : tests.reduce((s, t) => s + startsFrom(t), 0))
  return (
    <div className="sticky bottom-0 z-20 mt-6 rounded-t-tile border-t border-ink-100 bg-white/95 px-4 py-3 shadow-lift backdrop-blur sm:px-6" role="region" aria-label="Tests selected">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <span className="mr-1 text-body-sm font-semibold text-ink-900">
            {tests.length} {tests.length === 1 ? 'test' : 'tests'}
          </span>
          {tests.map((t) => (
            <span key={t.code} className="inline-flex items-center gap-1 rounded-chip bg-brand-50 py-0.5 pr-1 pl-2 text-caption text-brand-800">
              {t.shortName || t.name}
              <button type="button" aria-label={`Remove ${t.name}`} onClick={() => remove(t.code)} className="grid size-4 place-items-center rounded-full hover:bg-brand-100">
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-right">
            <span className="block text-caption text-ink-400">Starts from</span>
            <span className="tnum block text-body font-bold text-ink-900">{from === null ? '…' : rupees(from)}</span>
          </span>
          <Button asChild size="lg" className="shadow-cta">
            <Link href={bookHref(tests.map((t) => t.code))}>Book {tests.length === 1 ? 'test' : 'tests'}</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}

export function TestCardSkeleton() {
  return (
    <div className="flex items-center gap-3 rounded-tile bg-white p-5 shadow-tile" aria-hidden>
      <div className="size-10 animate-pulse rounded-tile bg-ink-50" />
      <div className="flex-1 space-y-2">
        <div className="h-4 w-1/2 animate-pulse rounded bg-ink-50" />
        <div className="h-3 w-1/3 animate-pulse rounded bg-ink-50" />
        <div className="h-3 w-2/3 animate-pulse rounded bg-ink-50" />
      </div>
      <div className="h-8 w-24 animate-pulse rounded-chip bg-ink-50" />
    </div>
  )
}
