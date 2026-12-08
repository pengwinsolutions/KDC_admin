'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback } from 'react'
import { AlertTriangle, Check, Clock, Droplets, FlaskConical, Home, SearchX, ShieldCheck, UtensilsCrossed } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { ApiError } from '@/lib/api/errors'
import { num } from '@/services/portal/patient'
import { getTest, labsNear, needsFasting, paramsText, reportTime, sampleText } from '@/services/portal/patient-labs'
import { Badge, CardSkeleton, EmptyState, PageHeader, Section } from '../ui/premium'
import { bookHref, MAX_TESTS, useCartHydration, useLabCart } from './cart'
import { useMemberRate, usePatientPlace } from './place'
import { AddButton, CartBar, LabsTabs, offPct, PlusTag, Price } from './ui'

const GONE = 'gone' as const

export function TestDetailScreen({ code }: { code: string }) {
  useCartHydration()
  const router = useRouter()
  const place = usePatientPlace()
  const pct = useMemberRate()
  const fetchTest = useCallback(() => getTest(code).catch((e) => (e instanceof ApiError && e.status === 404 ? GONE : Promise.reject(e))), [code])
  const fetchLabs = useCallback(() => (place ? labsNear({ tests: [code], city: place.city }) : new Promise<never>(() => undefined)), [code, place])
  const res = useResource(fetchTest, code)
  const labs = useResource(fetchLabs, `${code}|${place ? (place.city ?? '-') : ''}`)
  const add = useLabCart((s) => s.add)
  const cart = useLabCart((s) => s.tests)
  const t = res.data === GONE ? null : res.data

  if (res.data === GONE)
    return (
      <div className="space-y-5">
        <LabsTabs />
        <EmptyState icon={<SearchX />} title="This test isn’t available" body="It may have been removed from the catalogue, or the link is wrong." action={<Button asChild className="shadow-cta"><Link href="/my/lab-tests/search">Search tests</Link></Button>} />
      </div>
    )
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!t)
    return (
      <div className="space-y-5">
        <LabsTabs />
        <CardSkeleton rows={4} className="h-56" />
        <div className="grid gap-5 lg:grid-cols-2">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </div>
    )

  const off = offPct(t)
  // The same rule as everywhere: the cheapest lab serving the patient.
  const offers = labs.data?.labs ?? []
  const from = offers.length ? Math.min(...offers.map((l) => num(l.price))) : num(t.fromPrice ?? t.price)
  const prep = t.prep ?? []
  const covers = t.covers ?? []
  const audience = t.audience ?? []
  const bookNow = () => {
    // A booking takes up to 10 tests: with a full one, say so rather than leave this test out.
    if (cart.length >= MAX_TESTS && !cart.some((x) => x.code === t.code)) return void toast.error(`Up to ${MAX_TESTS} tests in one booking. Remove one to add this test.`)
    add(t)
    const codes = [...new Set([...cart.map((x) => x.code), t.code])]
    router.push(bookHref(codes))
  }

  return (
    <div className="space-y-5">
      <LabsTabs />
      <PageHeader title={t.name} subtitle={`${paramsText(t.parameters)} included`} back={{ href: '/my/lab-tests/search', label: 'Search tests' }} badge={t.category ? <Badge tone="brand" dot>{t.category.name}</Badge> : null} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="min-w-0 space-y-5">
          <Section>
            <div className="flex items-start gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-tile bg-brand-50 text-brand-600" aria-hidden>
                <FlaskConical className="size-6" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-title-sm font-bold text-ink-900">What this test measures</h2>
                <p className="mt-1 text-body text-ink-600">{t.description || `${t.name} — ${paramsText(t.parameters)}, processed at a NABL-accredited partner lab and reviewed by a registered pathologist.`}</p>
              </div>
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { Icon: UtensilsCrossed, label: 'Fasting', value: t.fasting || 'Not required' },
                { Icon: Clock, label: 'Report in', value: reportTime(t.reportHours) },
                { Icon: Droplets, label: 'Sample', value: sampleText(t.sampleTypes) },
                { Icon: Home, label: 'Collection', value: t.homeCollection ? 'Home / Lab' : 'Lab only' },
              ].map(({ Icon, label, value }) => (
                <div key={label} className="rounded-tile bg-ink-50/70 p-3">
                  <dt className="flex items-center gap-1.5 text-micro font-semibold tracking-wide text-ink-400 uppercase">
                    <Icon className="size-3.5" aria-hidden />
                    {label}
                  </dt>
                  <dd className="mt-1 text-body-sm font-bold text-ink-900">{value}</dd>
                </div>
              ))}
            </dl>
          </Section>

          {prep.length || needsFasting(t) ? (
            <section className="rounded-card bg-caution-50 p-5 sm:p-6">
              <h2 className="flex items-center gap-2 font-display text-title-sm font-bold text-caution-700">
                <AlertTriangle className="size-4" aria-hidden />
                How to prepare
              </h2>
              <ul className="mt-3 space-y-2 text-body text-caution-700/90">
                {(prep.length ? prep : [`Fast for ${t.fasting} before the sample is drawn. Water is permitted.`]).map((p) => (
                  <li key={p} className="flex gap-2.5">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-caution-600" />
                    {p}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {covers.length ? (
            <Section title="Parameters covered">
              <div className="flex flex-wrap gap-2">
                {covers.map((p) => (
                  <span key={p} className="rounded-chip bg-ink-50 px-2.5 py-1 text-body-sm text-ink-700">
                    {p}
                  </span>
                ))}
              </div>
            </Section>
          ) : null}

          {audience.length ? (
            <Section title="Who should take this test">
              <ul className="space-y-2 text-body text-ink-600">
                {audience.map((x) => (
                  <li key={x} className="flex gap-2.5">
                    <Check className="mt-1 size-4 shrink-0 text-vital-600" aria-hidden />
                    {x}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20">
          <div className="rounded-card bg-white p-5 shadow-card">
            <p className="text-caption text-ink-400">Starts from</p>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
              <Price amount={from} mrp={num(t.mrp)} pct={pct} size="font-display text-[28px] leading-none font-extrabold" />
              {off > 0 && !pct ? <span className="text-body-sm font-bold text-vital-700">{off}% off</span> : null}
            </div>
            {pct ? (
              <p className="mt-1.5 flex items-center gap-1.5 text-caption text-gold-700">
                <PlusTag />
                Your KDC+ Plus rate: {pct}% off lab tests
              </p>
            ) : null}
            <p className="mt-2 text-caption text-ink-500">
              {labs.loading
                ? 'Checking partner labs…'
                : labs.error
                  ? 'We couldn’t check the partner labs. You can still book; the labs are listed on the next step.'
                  : offers.length
                  ? `At ${offers.length} partner ${offers.length === 1 ? 'lab' : 'labs'}${labs.data?.local && place?.city ? ` in ${place.city}` : ''}. Prices vary by lab.`
                  : 'No partner lab offers this test yet.'}
            </p>
            <div className="mt-5 grid gap-2">
              <Button size="lg" className="shadow-cta" onClick={bookNow} disabled={!labs.loading && !labs.error && !offers.length}>
                Book test
              </Button>
              <AddButton test={t} size="md" className="w-full" />
            </div>
            <p className="mt-3 text-caption text-ink-400">Add more tests to book them together, for one collection.</p>
          </div>
          <div className="flex items-start gap-2.5 rounded-tile bg-brand-50 p-4 text-body-sm text-brand-800">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
            All KDC+ partner labs are NABL accredited.
          </div>
          <Link href="/my/lab-tests/search" className="block text-center text-body-sm font-semibold text-brand-700 hover:underline">
            Browse more tests
          </Link>
        </aside>
      </div>
      <CartBar />
    </div>
  )
}
