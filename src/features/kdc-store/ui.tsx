'use client'
import Link from 'next/link'
import { useCallback } from 'react'
import { ArrowDownRight, ArrowUpRight, CheckCircle2, Minus } from 'lucide-react'
import { count } from '@/lib/format'
import { cn } from '@/lib/utils'

/**
 * Building blocks of the KDC+ Store's screens (also used by the pharmacy portal's
 * shared screens): KPI tiles with comparison deltas, tabs with counts, a totals
 * footer under a table, compact "all clear" states, and URL state for tabs/filters.
 */

const inr2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** ₹ with Indian grouping and paise: ₹12,34,567.50. */
export const rupee2 = (n: number) => `${n < 0 ? '−' : ''}₹${inr2.format(Math.abs(n))}`

/** Change from `previous` to `current`, as a signed percentage (null when there's nothing to compare with). */
export const deltaPct = (current: number, previous: number) => (previous > 0 ? ((current - previous) / previous) * 100 : current > 0 ? null : 0)

export type KpiTone = 'default' | 'alert' | 'warn' | 'good'

/**
 * A dense KPI tile. `delta` shows the change against a comparison period; `upIsGood`
 * colours it (green when it moves the good way, red otherwise). `href` makes it a link.
 */
export function Kpi({ label, value, hint, delta, deltaLabel, upIsGood = true, tone = 'default', href, icon: Icon }: { label: string; value: React.ReactNode; hint?: React.ReactNode; delta?: number | null; deltaLabel?: string; upIsGood?: boolean; tone?: KpiTone; href?: string; icon?: React.ComponentType<{ className?: string }> }) {
  const body = (
    <>
      <span className="stat-bar absolute inset-x-0 top-0 h-[3px]" aria-hidden />
      <span className="stat-glow pointer-events-none absolute -top-10 -right-10 size-28 opacity-[0.14] transition-opacity group-hover:opacity-25" aria-hidden />
      <div className="relative flex items-start justify-between gap-2">
        <span className="min-w-0 pt-0.5 text-caption font-semibold text-ink-500">{label}</span>
        {Icon ? (
          <span className="stat-icon grid size-9 shrink-0 place-items-center rounded-[11px] text-white" aria-hidden>
            <Icon className="size-4" />
          </span>
        ) : null}
      </div>
      <div className={cn('tnum relative -mt-1 font-display text-[24px] leading-8 font-extrabold tracking-tight', tone === 'alert' ? 'text-critical-700' : tone === 'warn' ? 'text-caution-700' : tone === 'good' ? 'text-vital-700' : 'text-ink-900')}>{value}</div>
      <div className="relative mt-0.5 flex min-h-4 flex-wrap items-center gap-x-1.5 text-caption text-ink-400">
        {delta !== undefined ? <Delta value={delta} upIsGood={upIsGood} /> : null}
        {deltaLabel ? <span className="truncate">{deltaLabel}</span> : null}
        {hint ? <span className="tnum truncate">{hint}</span> : null}
      </div>
    </>
  )
  // Colours come from .stat-tile in globals.css (each tile in a row takes the next accent); tone still marks alerts and warnings.
  const cls = cn('stat-tile group relative block min-w-0 overflow-hidden rounded-[18px] bg-white px-4 py-3.5 shadow-tile transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card', tone === 'alert' && 'ring-1 ring-critical-200', tone === 'warn' && 'ring-1 ring-caution-200', href && 'focus-visible:outline-2 focus-visible:outline-brand-600')
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

export function Delta({ value, upIsGood = true }: { value: number | null; upIsGood?: boolean }) {
  if (value === null) return <span className="font-medium text-ink-500">new</span>
  const flat = Math.abs(value) < 0.5
  const good = flat ? null : value > 0 === upIsGood
  const Icon = flat ? Minus : value > 0 ? ArrowUpRight : ArrowDownRight
  return (
    <span className={cn('tnum inline-flex items-center gap-0.5 font-medium', good === null ? 'text-ink-500' : good ? 'text-vital-700' : 'text-critical-700')}>
      <Icon className="size-3.5" aria-hidden />
      {flat ? '0%' : `${value > 0 ? '+' : '−'}${Math.abs(value) >= 100 ? Math.round(Math.abs(value)) : Math.abs(value).toFixed(1).replace(/\.0$/, '')}%`}
    </span>
  )
}

/** A row of KPI tiles: 2 across on phones, up to `cols` on wide screens. */
export function KpiStrip({ children, cols = 4, loading, className }: { children?: React.ReactNode; cols?: 3 | 4 | 5 | 6; loading?: boolean; className?: string }) {
  const grid = { 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-2 lg:grid-cols-4', 5: 'sm:grid-cols-3 xl:grid-cols-5', 6: 'sm:grid-cols-3 xl:grid-cols-6' }[cols]
  return (
    <div className={cn('mb-4 grid grid-cols-2 gap-3', grid, className)} aria-busy={loading || undefined}>
      {loading ? Array.from({ length: cols }, (_, i) => <div key={i} className="h-[100px] animate-pulse rounded-[18px] bg-white shadow-tile" />) : children}
    </div>
  )
}

/** Status tabs with a count each; `value` '' is "All". Links or buttons, so they work with URL state. */
export function CountTabs<K extends string>({ tabs, value, onChange, label }: { tabs: { key: K; label: string; count?: number | null; tone?: 'alert' | 'warn' }[]; value: K; onChange: (k: K) => void; label: string }) {
  return (
    // Phones scroll the strip sideways; wider screens wrap it, so no tab is ever hidden past the edge.
    <div className="scrollbar-thin -mx-3 mb-3 overflow-x-auto px-3 sm:mx-0 sm:overflow-visible sm:px-0">
      <div role="tablist" aria-label={label} className="flex w-fit min-w-max gap-1 rounded-[14px] bg-ink-50/80 p-1 ring-1 ring-ink-100/70 sm:max-w-full sm:min-w-0 sm:flex-wrap">
        {tabs.map((t) => {
          const active = t.key === value
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(t.key)}
              className={cn('inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-1.5 text-body-sm font-medium whitespace-nowrap transition-all', active ? 'bg-white font-semibold text-brand-700 shadow-tile' : 'text-ink-500 hover:text-ink-800')}
            >
              {t.label}
              {t.count !== undefined && t.count !== null ? (
                <span className={cn('tnum rounded-full px-1.5 text-micro leading-[18px] font-semibold', t.count && t.tone === 'alert' ? 'bg-critical-50 text-critical-700' : t.count && t.tone === 'warn' ? 'bg-caution-50 text-caution-700' : active ? 'bg-brand-50 text-brand-700' : 'bg-ink-50 text-ink-500')}>{count(t.count)}</span>
              ) : null}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Quick-filter chips with counts (links, so they can be shared and opened from elsewhere). */
export function CountChips({ chips, label }: { chips: { label: string; href: string; active: boolean; count?: number | null; tone?: 'alert' | 'warn' }[]; label: string }) {
  return (
    <nav aria-label={label} className="mb-3 flex flex-wrap gap-1.5">
      {chips.map((c) => (
        <Link key={c.label} href={c.href} scroll={false} aria-current={c.active ? 'true' : undefined} className={cn('inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-caption font-medium ring-1 ring-inset transition-colors', c.active ? 'bg-linear-to-r from-brand-600 to-violet-600 text-white shadow-cta ring-transparent' : 'bg-white text-ink-600 ring-ink-100 hover:bg-ink-50')}>
          {c.label}
          {c.count !== undefined && c.count !== null ? <span className={cn('tnum rounded-full px-1.5 text-micro leading-4 font-semibold', c.active ? 'bg-white/20 text-white' : c.count && c.tone === 'alert' ? 'bg-critical-50 text-critical-700' : c.count && c.tone === 'warn' ? 'bg-caution-50 text-caution-700' : 'bg-ink-50 text-ink-500')}>{count(c.count)}</span> : null}
        </Link>
      ))}
    </nav>
  )
}

/**
 * The totals of a filtered list, as a footer strip right under its table: label on the
 * left, figures right-aligned. Rendered by the feature (the shared table has no footer).
 */
export function TotalsBar({ label, items, loading }: { label: string; items: { label: string; value: React.ReactNode; strong?: boolean }[]; loading?: boolean }) {
  return (
    <div className="-mt-2 mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-b-card border-t border-ink-100 bg-ink-50/70 px-5 pt-3.5 pb-2.5 text-body-sm shadow-tile" role="status" aria-busy={loading || undefined}>
      <span className="text-caption font-semibold tracking-wide text-ink-500 uppercase">{label}</span>
      <dl className="flex flex-wrap items-baseline justify-end gap-x-6 gap-y-1">
        {items.map((i) => (
          <div key={i.label} className="flex items-baseline gap-2">
            <dt className="text-caption text-ink-400">{i.label}</dt>
            <dd className={cn('tnum text-right', i.strong ? 'font-semibold text-ink-900' : 'text-ink-700', loading && 'opacity-50')}>{i.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** A compact "nothing to do" line, in place of a big empty box. */
export function AllClear({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2 px-5 py-3 text-body-sm text-ink-500">
      <CheckCircle2 className="size-4 shrink-0 text-vital-600" aria-hidden />
      {children}
    </p>
  )
}

/**
 * Mirrors screen state into the URL query without a navigation or history entry
 * (Next keeps useSearchParams in sync with history.replaceState). Empty values and
 * page 1 are dropped.
 */
export function useUrlSync() {
  return useCallback((changes: Record<string, string | number | null | undefined>) => {
    const next = new URLSearchParams(window.location.search)
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === undefined || v === '' || (k === 'page' && Number(v) === 1)) next.delete(k)
      else next.set(k, String(v))
    }
    const qs = next.toString()
    if (qs === window.location.search.replace(/^\?/, '')) return
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`)
  }, [])
}

/** `onQueryChange` for a DataTable whose search, page and the given filter keys live in the URL. */
export function useListUrl(filterKeys: string[]) {
  const sync = useUrlSync()
  const keys = filterKeys.join(',')
  return useCallback(
    (s: { q: string; page: number; filters: Record<string, string> }) => sync({ q: s.q, page: s.page, ...Object.fromEntries(keys.split(',').filter(Boolean).map((k) => [k, s.filters[k] ?? ''])) }),
    [sync, keys],
  )
}
