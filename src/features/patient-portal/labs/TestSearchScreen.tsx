'use client'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { Search, SearchX } from 'lucide-react'
import { ErrorState } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { cn } from '@/lib/utils'
import { listTestCategories, searchTests, TEST_FILTERS, type TestFilter } from '@/services/portal/patient-labs'
import { EmptyState, PageHeader } from '../ui/premium'
import { useCartHydration } from './cart'
import { usePatientPlace } from './place'
import { CartBar, LabsTabs, TestCard, TestCardSkeleton } from './ui'

/** The server's page size cap (TestSearchDto limit ≤ 50). */
const PAGE = 50

const chip = (on: boolean) => cn('h-8 shrink-0 rounded-full px-3.5 text-body-sm font-medium ring-1 ring-inset transition-colors focus-visible:outline-2 focus-visible:outline-brand-600', on ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink-600 ring-ink-100 hover:bg-ink-50')

/** The app's test search: text, category and quick filters, all kept in the URL. */
export function TestSearchScreen() {
  useCartHydration()
  const router = useRouter()
  const path = usePathname()
  const params = useSearchParams()
  const q = params.get('q') ?? ''
  const category = params.get('category') ?? ''
  const filter = (TEST_FILTERS.some((f) => f.id === params.get('filter')) ? params.get('filter') : 'all') as TestFilter
  const [text, setText] = useState(q)

  const setParam = useCallback(
    (next: Record<string, string>) => {
      const p = new URLSearchParams(params.toString())
      for (const [k, v] of Object.entries(next)) if (v && v !== 'all') p.set(k, v); else p.delete(k)
      const s = p.toString()
      router.replace(s ? `${path}?${s}` : path, { scroll: false })
    },
    [params, path, router],
  )

  // Typing updates the URL after a short pause.
  useEffect(() => {
    if (text.trim() === q) return
    const t = setTimeout(() => setParam({ q: text.trim() }), 300)
    return () => clearTimeout(t)
  }, [text, q, setParam])

  const cats = useResource(listTestCategories)
  const place = usePatientPlace()
  // "Starts from" is the cheapest lab in the patient's city: wait for it so prices don't change under them.
  // Pages 1…n of the server's list for this search; "Show more" asks for one more page.
  const listKey = `${q}|${category}|${filter}|${place ? (place.city ?? '-') : ''}`
  const [more, setMore] = useState<{ key: string; pages: number }>({ key: listKey, pages: 1 })
  const pages = more.key === listKey ? more.pages : 1
  const fetcher = useCallback(async () => {
    if (!place) return new Promise<never>(() => undefined)
    const all = await Promise.all(Array.from({ length: pages }, (_, i) => searchTests({ text: q, category, filter, city: place.city, page: i + 1, limit: PAGE })))
    return { rows: all.flatMap((p) => p.rows), total: all[0]?.total ?? 0 }
  }, [q, category, filter, place, pages])
  const res = useResource(fetcher, `${listKey}|${pages}`)
  const catName = cats.data?.find((c) => c.slug === category)?.name

  return (
    <div>
      <LabsTabs />
      <PageHeader title={catName ?? 'Search tests'} subtitle={catName ? 'Tests in this category' : 'Find a test, add it to your booking, and choose a lab.'} back={{ href: '/my/lab-tests', label: 'Lab tests' }} />
      <div className="space-y-4 rounded-card bg-white p-5 shadow-card">
        <label className="relative block">
          <span className="sr-only">Search tests</span>
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Search tests" className="h-11 w-full rounded-ctl bg-ink-50/60 pr-3 pl-10 text-body text-ink-900 ring-1 ring-ink-100 outline-none ring-inset placeholder:text-ink-300 focus:bg-white focus:ring-2 focus:ring-brand-500" />
        </label>
        <div className="flex gap-2 overflow-x-auto pb-0.5" role="group" aria-label="Filters">
          {TEST_FILTERS.map((f) => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} className={chip(filter === f.id)} onClick={() => setParam({ filter: f.id })}>
              {f.label}
            </button>
          ))}
        </div>
        {cats.data?.length ? (
          <div className="flex gap-2 overflow-x-auto pb-0.5" role="group" aria-label="Category">
            <button type="button" aria-pressed={!category} className={chip(!category)} onClick={() => setParam({ category: '' })}>
              All categories
            </button>
            {cats.data
              .filter((c) => c.tests > 0)
              .map((c) => (
                <button key={c.slug} type="button" aria-pressed={category === c.slug} className={chip(category === c.slug)} onClick={() => setParam({ category: c.slug })}>
                  {c.name}
                </button>
              ))}
          </div>
        ) : null}
      </div>

      <div className="mt-5" aria-live="polite" aria-busy={res.loading}>
        {res.error ? (
          <ErrorState message={res.error} onRetry={res.reload} />
        ) : !res.data || (res.loading && pages === 1) ? (
          <div className="space-y-3">{[0, 1, 2, 3].map((i) => <TestCardSkeleton key={i} />)}</div>
        ) : res.data.rows.length ? (
          <>
            <p className="mb-3 text-caption text-ink-400">
              {res.data.total} {res.data.total === 1 ? 'test' : 'tests'} found
            </p>
            <div className="space-y-3">{res.data.rows.map((t) => <TestCard key={t.code} test={t} />)}</div>
            {res.data.rows.length < res.data.total ? (
              <div className="mt-4 flex justify-center">
                <Button variant="secondary" disabled={res.loading} onClick={() => setMore({ key: listKey, pages: pages + 1 })}>
                  {res.loading ? 'Loading…' : `Show more (${res.data.total - res.data.rows.length} more)`}
                </Button>
              </div>
            ) : null}
          </>
        ) : (
          <EmptyState
            icon={<SearchX />}
            title="No tests found"
            body="We couldn’t find that test. Check the spelling or browse the categories."
            action={
              <Button variant="secondary" onClick={() => { setText(''); router.replace(path) }}>
                Clear search
              </Button>
            }
          />
        )}
      </div>
      <CartBar />
    </div>
  )
}
