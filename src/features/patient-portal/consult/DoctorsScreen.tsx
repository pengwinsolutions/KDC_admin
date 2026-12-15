'use client'
/**
 * Book a doctor: the directory with the app's search, filters and sorts (GET /public/doctors).
 * Everything is in the URL (?q=&specialty=&mode=&lang=&gender=&exp=&feeMin=&fee=&avail=&sort=) so a
 * search can be shared, reloaded or opened in a new tab. Only the values these filters offer are
 * read from it; anything else (a hand-edited `fee=-5`) is ignored rather than sent to the server.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Search, SearchX, SlidersHorizontal, Stethoscope, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { getMe } from '@/services/portal/patient'
import { Select } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { ErrorState } from '@/components/data/primitives'
import { EmptyState, PageHero, Section } from '../ui/premium'
import { listSpecialties, searchDoctors, type SpecialtyView, type AvailabilityFilter, type DoctorSearch, type SortKey } from '@/services/portal/patient-consult'
import { BOOKABLE_MODES, DoctorTile, DoctorTileSkeleton, MODE, addDays, isMode, plural, todayIst, useLoad, usePlus } from './shared'

const LANGUAGES = ['English', 'Hindi', 'Telugu', 'Tamil', 'Kannada', 'Marathi']
const AVAILABILITY: { id: AvailabilityFilter; label: string }[] = [
  { id: 'now', label: 'Available now' },
  { id: 'today', label: 'Today' },
  { id: 'tomorrow', label: 'Tomorrow' },
  { id: 'week', label: 'Next 7 days' },
]
const EXPERIENCE: { id: string; label: string; min: number; max?: number }[] = [
  { id: '0-5', label: '0–5 yrs', min: 0, max: 5 },
  { id: '5-10', label: '5–10 yrs', min: 5, max: 10 },
  { id: '10-15', label: '10–15 yrs', min: 10, max: 15 },
  { id: '15+', label: '15+ yrs', min: 15 },
]
/** The fee range's ends (the app's FEE_FLOOR…FEE_CEILING steps). `fee` is the maximum, `feeMin` the minimum. */
const FEE_MINS = [
  { id: '', label: 'Any' },
  { id: '200', label: '₹200' },
  { id: '300', label: '₹300' },
  { id: '500', label: '₹500' },
  { id: '800', label: '₹800' },
]
const FEE_MAXES = [
  { id: '', label: 'Any' },
  { id: '300', label: '₹300' },
  { id: '500', label: '₹500' },
  { id: '800', label: '₹800' },
  { id: '1200', label: '₹1,200' },
]
const SORTS: { id: SortKey; label: string }[] = [
  { id: 'relevance', label: 'Relevance' },
  { id: 'rating', label: 'Rating' },
  { id: 'experience', label: 'Experience' },
  { id: 'fee', label: 'Fee: low to high' },
]
const GENDERS = [
  { id: '', label: 'Any' },
  { id: 'male', label: 'Male' },
  { id: 'female', label: 'Female' },
]

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-body-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-600 [&_svg]:size-3.5',
        on ? 'bg-brand-600 text-white shadow-cta' : 'bg-white text-ink-600 ring-1 ring-inset ring-ink-100 hover:bg-brand-50/60 hover:text-brand-700',
      )}
    >
      {children}
    </button>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2 text-caption font-bold tracking-wide text-ink-400 uppercase">{title}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  )
}

export function DoctorsScreen() {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const get = useCallback((k: string) => sp.get(k) ?? '', [sp])

  const set = useCallback(
    (patch: Record<string, string | null>) => {
      const p = new URLSearchParams(sp.toString())
      for (const [k, v] of Object.entries(patch)) {
        if (v) p.set(k, v)
        else p.delete(k)
      }
      const s = p.toString()
      router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false })
    },
    [sp, router, pathname],
  )
  const toggle = (k: string, v: string) => set({ [k]: get(k) === v ? null : v })

  // Search text: typed here, written to the URL after a pause.
  const urlQ = get('q')
  const [text, setText] = useState(urlQ)
  const [lastUrlQ, setLastUrlQ] = useState(urlQ)
  if (urlQ !== lastUrlQ) {
    setLastUrlQ(urlQ)
    setText(urlQ)
  }
  useEffect(() => {
    if (text.trim() === urlQ) return
    const t = setTimeout(() => set({ q: text.trim() || null }), 300)
    return () => clearTimeout(t)
  }, [text, urlQ, set])

  const [showFilters, setShowFilters] = useState(false)
  const specialtiesRes = useLoad(listSpecialties, 'specialties')
  // Only departments with a doctor to book (an empty one is a dead end), as in the app; the header counts the same list.
  const specialties = useMemo(() => {
    const keep = (l: SpecialtyView[] | null) => (l ? l.filter((x) => x.doctorCount > 0) : null)
    return { data: keep(specialtiesRes.data), stale: keep(specialtiesRes.stale) }
  }, [specialtiesRes.data, specialtiesRes.stale])
  const plus = usePlus()

  // Known values only (see the header).
  const langs = useMemo(() => get('lang').split(',').filter((l) => LANGUAGES.includes(l)), [get])
  const mode = BOOKABLE_MODES.find((m) => m === get('mode')) ?? ''
  const exp = EXPERIENCE.find((e) => e.id === get('exp'))
  const feeMin = FEE_MINS.find((f) => f.id && f.id === get('feeMin'))?.id ?? ''
  const feeMaxRaw = FEE_MAXES.find((f) => f.id && f.id === get('fee'))?.id ?? ''
  const feeMax = feeMaxRaw && feeMin && Number(feeMaxRaw) <= Number(feeMin) ? '' : feeMaxRaw
  const gender = get('gender') === 'male' || get('gender') === 'female' ? (get('gender') as 'male' | 'female') : ''
  const avail = AVAILABILITY.find((a) => a.id === get('avail'))?.id ?? ''
  const slug = /^[a-z0-9-]{1,80}$/.test(get('specialty')) ? get('specialty') : ''
  const specialty = slug && specialties.data && !specialties.data.some((x) => x.slug === slug) ? '' : slug
  const query: DoctorSearch = {
    q: urlQ.slice(0, 100),
    specialty,
    mode: isMode(mode) ? mode : '',
    languages: langs,
    gender,
    experienceMin: exp?.min,
    experienceMax: exp?.max,
    feeMin: feeMin ? Number(feeMin) : undefined,
    feeMax: feeMax ? Number(feeMax) : undefined,
    availability: avail as AvailabilityFilter,
    sort: (SORTS.some((s) => s.id === get('sort')) ? get('sort') : 'relevance') as SortKey,
  }
  // The patient's city first, as in the app; the list waits for it rather than reordering under them.
  const me = useResource(getMe)
  const ready = Boolean(me.data || me.error)
  if (me.data?.city) query.near = me.data.city
  const key = JSON.stringify([query, ready])
  const today = todayIst()
  const list = useLoad(() => (ready ? searchDoctors(query, addDays(today, 1)) : new Promise<never>(() => undefined)), key)
  const rows = list.data ?? (list.loading ? list.stale : null)
  const availableToday = rows?.filter((d) => d.availableToday).length ?? 0
  const filterCount = [specialty, mode, langs.length ? 'x' : '', gender, exp?.id, feeMin || feeMax ? 'x' : '', avail].filter(Boolean).length
  const specialtyName = specialties.data?.find((s) => s.slug === query.specialty)?.name

  const filters = (
    <div className="space-y-5">
      <Group title="Availability">
        {AVAILABILITY.map((a) => (
          <Chip key={a.id} on={query.availability === a.id} onClick={() => toggle('avail', a.id)}>{a.label}</Chip>
        ))}
      </Group>
      <Group title="Consultation type">
        {BOOKABLE_MODES.map((m) => {
          const I = MODE[m].Icon
          return (
            <Chip key={m} on={mode === m} onClick={() => toggle('mode', m)}>
              <I aria-hidden />
              {MODE[m].short}
            </Chip>
          )
        })}
      </Group>
      <Group title="Language">
        {LANGUAGES.map((l) => (
          <Chip key={l} on={langs.includes(l)} onClick={() => set({ lang: (langs.includes(l) ? langs.filter((x) => x !== l) : [...langs, l]).join(',') || null })}>{l}</Chip>
        ))}
      </Group>
      <fieldset>
        <legend className="mb-2 text-caption font-bold tracking-wide text-ink-400 uppercase">Consultation fee</legend>
        <div className="grid grid-cols-2 gap-2">
          <label className="block min-w-0">
            <span className="mb-1 block text-caption text-ink-500">Min</span>
            <Select ariaLabel="Minimum fee" value={feeMin} onValueChange={(v) => set({ feeMin: v || null, ...(v && feeMax && Number(feeMax) <= Number(v) ? { fee: null } : {}) })} options={FEE_MINS.map((f) => ({ value: f.id, label: f.label }))} />
          </label>
          <label className="block min-w-0">
            <span className="mb-1 block text-caption text-ink-500">Max</span>
            <Select ariaLabel="Maximum fee" value={feeMax} onValueChange={(v) => set({ fee: v || null })} options={FEE_MAXES.filter((f) => !f.id || !feeMin || Number(f.id) > Number(feeMin)).map((f) => ({ value: f.id, label: f.label }))} />
          </label>
        </div>
      </fieldset>
      <Group title="Experience">
        {EXPERIENCE.map((e) => (
          <Chip key={e.id} on={exp?.id === e.id} onClick={() => toggle('exp', e.id)}>{e.label}</Chip>
        ))}
      </Group>
      <Group title="Gender">
        {GENDERS.map((g) => (
          <Chip key={g.id || 'any'} on={gender === g.id} onClick={() => set({ gender: g.id || null })}>{g.label}</Chip>
        ))}
      </Group>
      {filterCount ? (
        <Button variant="ghost" size="sm" onClick={() => set({ specialty: null, mode: null, lang: null, gender: null, exp: null, fee: null, feeMin: null, avail: null })}>
          <X />
          Clear filters
        </Button>
      ) : null}
    </div>
  )

  return (
    <div className="space-y-5">
      <PageHero
        eyebrow="Book a doctor"
        title="Consult a verified doctor"
        subtitle={`Video or in-clinic${specialties.data?.length ? ` across ${plural(specialties.data.length, 'department')}` : ''}. Pick a time that suits you; your prescription is saved to KDC+.`}
      >
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            set({ q: text.trim() || null })
          }}
          className="flex max-w-2xl items-center gap-2 rounded-full bg-white p-1.5 pl-4 shadow-lift"
        >
          <Search className="size-5 shrink-0 text-ink-400" aria-hidden />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search doctors or specialties"
            aria-label="Search doctors or specialties"
            className="h-10 min-w-0 flex-1 bg-transparent text-body text-ink-900 outline-none placeholder:text-ink-300"
          />
          {text ? (
            <button type="button" aria-label="Clear search" onClick={() => { setText(''); set({ q: null }) }} className="grid size-8 place-items-center rounded-full text-ink-400 hover:bg-ink-50">
              <X className="size-4" />
            </button>
          ) : null}
          <Button type="submit" size="lg" className="rounded-full shadow-cta">Search</Button>
        </form>
        <div className="mt-4 flex flex-wrap gap-2" aria-label="Browse by specialty">
          {(specialties.stale ?? []).slice(0, 10).map((s) => {
            const on = query.specialty === s.slug
            return (
              <button
                key={s.slug}
                type="button"
                aria-pressed={on}
                onClick={() => toggle('specialty', s.slug)}
                className={cn('h-8 rounded-full px-3 text-body-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-white', on ? 'bg-white text-brand-800' : 'bg-white/12 text-white ring-1 ring-inset ring-white/25 hover:bg-white/20')}
              >
                {s.name}
              </button>
            )
          })}
        </div>
      </PageHero>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[280px_minmax(0,1fr)] lg:items-start">
        <aside className={cn('min-w-0 lg:sticky lg:top-20 lg:block', showFilters ? 'block' : 'hidden')} aria-label="Filters">
          <Section title="Filters" action={<button type="button" className="text-caption font-medium text-brand-700 lg:hidden" onClick={() => setShowFilters(false)}>Done</button>}>
            {specialties.data && specialties.data.length > 10 ? (
              <div className="mb-5">
                <p className="mb-2 text-caption font-bold tracking-wide text-ink-400 uppercase">Specialty</p>
                <Select
                  ariaLabel="Specialty"
                  value={query.specialty ?? ''}
                  onValueChange={(v) => set({ specialty: v || null })}
                  options={[{ value: '', label: 'All specialties' }, ...specialties.data.map((s) => ({ value: s.slug, label: s.name }))]}
                />
              </div>
            ) : null}
            {filters}
          </Section>
        </aside>

        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-title-md font-extrabold text-ink-900">{specialtyName ?? (urlQ ? `Results for “${urlQ}”` : 'All doctors')}</h2>
              <p className="text-body-sm text-ink-500" aria-live="polite">
                {rows ? (
                  <>
                    {plural(rows.length, 'doctor')} available
                    {availableToday ? <span className="ml-2 font-semibold text-vital-700">· {availableToday} available today</span> : null}
                  </>
                ) : (
                  'Finding doctors…'
                )}
              </p>
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Button variant="secondary" className="lg:hidden" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>
                <SlidersHorizontal />
                Filters{filterCount ? ` (${filterCount})` : ''}
              </Button>
              <Select ariaLabel="Sort by" className="w-44 max-w-full" value={query.sort ?? 'relevance'} onValueChange={(v) => set({ sort: v === 'relevance' ? null : v })} options={SORTS.map((s) => ({ value: s.id, label: s.label }))} />
            </div>
          </div>

          {list.error ? (
            <div className="rounded-card bg-white shadow-tile">
              <ErrorState message={list.error} onRetry={list.reload} />
            </div>
          ) : !rows ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {Array.from({ length: 6 }, (_, i) => <DoctorTileSkeleton key={i} />)}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={urlQ || filterCount ? <SearchX /> : <Stethoscope />}
              title="No matches found"
              body={urlQ ? `We couldn’t find a doctor for “${urlQ}”. Try removing a filter.` : 'No doctors match these filters. Try removing a filter.'}
              action={
                filterCount || urlQ ? (
                  <Button variant="secondary" onClick={() => { setText(''); router.replace(pathname, { scroll: false }) }}>Clear search and filters</Button>
                ) : undefined
              }
            />
          ) : (
            <div className={cn('grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3 transition-opacity [&>*]:min-w-0', list.loading && 'opacity-60')}>
              {rows.map((d) => <DoctorTile key={d.code} d={d} rate={plus?.rate ?? 0} />)}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
