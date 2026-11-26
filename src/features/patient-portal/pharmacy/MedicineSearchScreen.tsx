'use client'
/** Medicine search (the app's MedicineSearchScreen): debounced text, filters and category, all in the URL (?q=&filter=&category=). */
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { Loader2, Search, SearchX, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { EmptyState, PageHeader } from '@/features/patient-portal/ui/premium'
import { MEDICINE_FILTERS, SEARCH_PAGE, isMedicineFilter, listMedicineCategories, searchMedicines, type MedicineCategory, type MedicineView } from '@/services/portal/patient-pharmacy'
import { CartBar, CartButton, MedicineTile, MedicineTileSkeleton, useMemberRate } from './parts'

const DEBOUNCE_MS = 300

interface Results {
  key: string
  rows: MedicineView[]
  total: number
  page: number
}

export function MedicineSearchScreen() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const q = params.get('q') ?? ''
  const category = params.get('category') ?? ''
  const rawFilter = params.get('filter')
  const filter = isMedicineFilter(rawFilter) ? rawFilter : 'all'
  const key = `${q}|${category}|${filter}`

  const [text, setText] = useState(q)
  const [categories, setCategories] = useState<MedicineCategory[] | null>(null)
  const [results, setResults] = useState<Results | null>(null)
  const [error, setError] = useState<{ key: string; message: string } | null>(null)
  const [more, setMore] = useState(false)
  const [tick, setTick] = useState(0)
  const rate = useMemberRate()

  // Typing updates the URL after a pause (replace: the back button leaves the search, not each letter).
  const setParams = (next: Record<string, string>) => {
    const p = new URLSearchParams(params.toString())
    for (const [k, v] of Object.entries(next)) {
      if (v && !(k === 'filter' && v === 'all')) p.set(k, v)
      else p.delete(k)
    }
    const s = p.toString()
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false })
  }
  const setParamsRef = useRef(setParams)
  useEffect(() => {
    setParamsRef.current = setParams
  })
  useEffect(() => {
    if (text.trim() === q.trim()) return
    const t = setTimeout(() => setParamsRef.current({ q: text.trim() }), DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [text, q])

  useEffect(() => {
    listMedicineCategories().then(setCategories, () => setCategories([]))
  }, [])

  useEffect(() => {
    let live = true
    searchMedicines({ text: q, category, filter, page: 1 }).then(
      (r) => live && setResults({ key, rows: r.rows, total: r.total, page: 1 }),
      (e) => live && setError({ key, message: errorText(e) }),
    )
    return () => {
      live = false
    }
  }, [key, q, category, filter, tick])

  const loading = results?.key !== key && error?.key !== key
  const failed = error?.key === key && results?.key !== key ? error.message : null
  const shown = results?.key === key ? results : null
  const categoryName = categories?.find((c) => c.slug === category)?.name

  const loadMore = async () => {
    if (!shown || more) return
    setMore(true)
    try {
      const r = await searchMedicines({ text: q, category, filter, page: shown.page + 1 })
      setResults((cur) => (cur && cur.key === key ? { ...cur, rows: [...cur.rows, ...r.rows.filter((m) => !cur.rows.some((x) => x.code === m.code))], page: cur.page + 1, total: r.total } : cur))
    } catch (e) {
      setError({ key: `${key}#more`, message: errorText(e) })
    } finally {
      setMore(false)
    }
  }

  return (
    <div>
      <PageHeader title="Search medicines" subtitle={categoryName ?? 'Genuine medicines from KDC+ partner pharmacies.'} back={{ href: '/my/pharmacy', label: 'Pharmacy' }} actions={<CartButton />} />

      <div className="z-20 mb-5 sm:sticky sm:top-16 space-y-3 rounded-card bg-white p-4 shadow-card sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <label htmlFor="medicine-q" className="sr-only">
              Search medicines
            </label>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
            <input
              id="medicine-q"
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Search by name, composition or brand"
              className="h-11 w-full rounded-ctl bg-ink-50/60 pr-10 pl-10 text-body text-ink-900 ring-1 ring-inset ring-ink-100 outline-none placeholder:text-ink-400 focus:bg-white focus:ring-2 focus:ring-brand-500"
              autoComplete="off"
              autoFocus={!category}
            />
            {text ? (
              <button type="button" onClick={() => setText('')} aria-label="Clear search" className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-ink-400 hover:bg-ink-100 hover:text-ink-700">
                <X className="size-4" />
              </button>
            ) : null}
          </div>
          <div className="sm:w-60">
            <Select
              ariaLabel="Category"
              className="h-11 rounded-ctl"
              value={category}
              onValueChange={(v) => setParams({ category: v })}
              options={[{ value: '', label: 'All categories' }, ...(categories ?? []).map((c) => ({ value: c.slug, label: c.name }))]}
            />
          </div>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-0.5" role="radiogroup" aria-label="Filter">
          {MEDICINE_FILTERS.map((f) => {
            const on = f.id === filter
            return (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setParams({ filter: f.id })}
                className={cn('h-8 shrink-0 rounded-full px-3.5 text-body-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-600', on ? 'bg-brand-600 text-white shadow-cta' : 'bg-white text-ink-600 ring-1 ring-inset ring-ink-100 hover:bg-ink-50')}
              >
                {f.label}
              </button>
            )
          })}
        </div>
      </div>

      <p className="mb-3 text-caption text-ink-500" aria-live="polite">
        {loading ? 'Searching…' : shown ? `${shown.total} ${shown.total === 1 ? 'result' : 'results'}${q.trim() ? ` for “${q.trim()}”` : ''}` : ''}
      </p>

      {failed ? (
        <EmptyState
          icon={<SearchX />}
          title="We couldn’t load this"
          body={failed}
          action={
            <Button variant="secondary" onClick={() => setTick((t) => t + 1)}>
              Try again
            </Button>
          }
        />
      ) : loading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <MedicineTileSkeleton key={i} />
          ))}
        </div>
      ) : shown && shown.rows.length ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {shown.rows.map((m) => (
              <MedicineTile key={m.code} m={m} pct={rate?.pct ?? 0} />
            ))}
          </div>
          {shown.rows.length < shown.total ? (
            <div className="mt-5 flex justify-center">
              <Button variant="secondary" size="lg" onClick={loadMore} disabled={more}>
                {more ? <Loader2 className="animate-spin" /> : null}
                Show more ({shown.total - shown.rows.length} left)
              </Button>
            </div>
          ) : shown.total > SEARCH_PAGE ? (
            <p className="mt-5 text-center text-caption text-ink-400">That’s everything.</p>
          ) : null}
        </>
      ) : (
        <EmptyState
          icon={<SearchX />}
          title="No matches found"
          body="We couldn’t find that medicine. Check the spelling or try the generic name."
          action={
            <Button asChild variant="secondary">
              <Link href="/my/pharmacy/prescription">
                <Upload />
                Upload a prescription instead
              </Link>
            </Button>
          }
        />
      )}

      <CartBar />
    </div>
  )
}
