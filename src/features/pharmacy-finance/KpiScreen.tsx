'use client'
import Link from 'next/link'
import { useCallback, useMemo, useState } from 'react'
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, Download, Gauge, Timer, Truck, Undo2 } from 'lucide-react'
import { EmptyState, ErrorState, PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { LIVE } from '@/lib/api/config'
import { downloadCsv } from '@/lib/csv'
import { count } from '@/lib/format'
import { cn } from '@/lib/utils'
import { pharmacyKpis, type PharmacyKpis } from '@/services/pharmacy-money.service'
import { NeedsServer } from '../inventory/shared'
import { partnerHref } from '../pharmacy/PartnerSheet'
import { Kpi, KpiStrip, useUrlSync } from '../kdc-store/ui'
import { paise, shiftDays, todayIst } from './ui'

type Dir = 'asc' | 'desc'

interface Metric {
  key: string
  label: string
  short?: string
  value: (r: PharmacyKpis) => number | null
  format: (v: number) => string
  /** Higher is better (green when well above the network), or lower is better. Undefined: not judged. */
  better?: 'high' | 'low'
  hint?: string
  hideBelow?: 'md' | 'lg' | 'xl'
}

const pct = (v: number) => `${v.toFixed(1).replace(/\.0$/, '')}%`
const mins = (v: number) => (v >= 90 ? `${(v / 60).toFixed(1).replace(/\.0$/, '')} h` : `${v.toFixed(v < 10 ? 1 : 0).replace(/\.0$/, '')} min`)

const METRICS: Metric[] = [
  { key: 'delivered', label: 'Delivered', value: (r) => r.orders.delivered, format: count, hint: 'Orders delivered in the range' },
  { key: 'fill', label: 'Fill rate', value: (r) => r.fillRatePct, format: pct, better: 'high', hint: 'Delivered ÷ (delivered + declined + cancelled by the pharmacy + returned undelivered)' },
  { key: 'unitFill', label: 'Unit fill', value: (r) => r.unitFillRatePct, format: pct, better: 'high', hint: 'Packs delivered ÷ (delivered + cut by accepted reductions or removals)', hideBelow: 'xl' },
  { key: 'decline', label: 'Decline rate', value: (r) => r.declineRatePct, format: pct, better: 'low', hint: 'Declined ÷ (assigned + declined)' },
  { key: 'accept', label: 'Accept time', short: 'Accept', value: (r) => r.avgAcceptMinutes, format: mins, better: 'low', hint: 'Average, assigned → accepted', hideBelow: 'md' },
  { key: 'pack', label: 'Pack time', short: 'Pack', value: (r) => r.avgPackMinutes, format: mins, better: 'low', hint: 'Average, accepted → packed', hideBelow: 'md' },
  { key: 'onTime', label: 'On time', value: (r) => r.onTimePct, format: pct, better: 'high', hint: 'Delivered before the delivery window ended', hideBelow: 'lg' },
  { key: 'returns', label: 'Returns', value: (r) => r.returns.ratePct, format: pct, better: 'low', hint: 'Return requests ÷ delivered orders', hideBelow: 'lg' },
  { key: 'sales', label: 'Sales', value: (r) => r.salesPaise, format: (v) => paise(v), hint: 'Delivered order totals, delivery fee included', hideBelow: 'xl' },
  { key: 'revenue', label: 'Revenue', value: (r) => r.revenuePaise, format: (v) => paise(v), hint: 'Medicines delivered less member saving and credit notes' },
  { key: 'stock', label: 'Stock at cost', value: (r) => r.stock.valueAtCostPaise ?? null, format: (v) => paise(v), hint: 'Active batches now', hideBelow: 'xl' },
]

const PRESETS = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
]

/** Mean and standard deviation of the pharmacies that have a value. */
function spread(rows: PharmacyKpis[], m: Metric) {
  const vs = rows.map(m.value).filter((v): v is number => v !== null)
  if (vs.length < 3) return null
  const mean = vs.reduce((a, b) => a + b, 0) / vs.length
  const sd = Math.sqrt(vs.reduce((a, b) => a + (b - mean) ** 2, 0) / vs.length)
  return { mean, sd }
}

/** good / bad when more than one standard deviation from the network mean (and a real gap). */
function judge(v: number | null, m: Metric, s: { mean: number; sd: number } | null): 'good' | 'bad' | null {
  if (v === null || !m.better || !s || s.sd === 0) return null
  const z = (v - s.mean) / s.sd
  if (Math.abs(z) < 1) return null
  const gap = Math.abs(v - s.mean)
  if (m.format === pct && gap < 3) return null
  return (z > 0) === (m.better === 'high') ? 'good' : 'bad'
}

/**
 * Admin → Pharmacy → Partner KPIs: every active partner side by side for a date range,
 * sortable, with values well away from the network average highlighted. pharmacy.view.
 */
export function KpiScreen({ initialFrom, initialTo }: { initialFrom?: string; initialTo?: string }) {
  const sync = useUrlSync()
  const valid = (s?: string) => Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s))
  const [range, setRange] = useState(() => ({ from: valid(initialFrom) ? initialFrom! : shiftDays(todayIst(), -29), to: valid(initialTo) ? initialTo! : todayIst() }))
  const [sort, setSort] = useState<{ key: string; dir: Dir }>({ key: 'fill', dir: 'desc' })
  const fetcher = useCallback(() => pharmacyKpis(range.from, range.to), [range])
  const res = useResource(fetcher, `${range.from}:${range.to}`, { keepOnError: true })

  const apply = (from: string, to: string) => {
    if (!valid(from) || !valid(to) || from > to) return
    setRange({ from, to })
    sync({ from, to })
  }
  const preset = (days: number) => apply(shiftDays(todayIst(), -(days - 1)), todayIst())
  const activePreset = range.to === todayIst() ? PRESETS.find((p) => shiftDays(todayIst(), -(p.days - 1)) === range.from)?.days : undefined

  const rows = useMemo(() => res.data?.rows ?? [], [res.data])
  const spreads = useMemo(() => Object.fromEntries(METRICS.map((m) => [m.key, spread(rows, m)])), [rows])
  const sorted = useMemo(() => {
    if (sort.key === 'name') return [...rows].sort((a, b) => a.pharmacy.name.localeCompare(b.pharmacy.name) * (sort.dir === 'asc' ? 1 : -1))
    const m = METRICS.find((x) => x.key === sort.key)!
    return [...rows].sort((a, b) => {
      const va = m.value(a)
      const vb = m.value(b)
      if (va === null && vb === null) return 0
      if (va === null) return 1
      if (vb === null) return -1
      return (va - vb) * (sort.dir === 'asc' ? 1 : -1)
    })
  }, [rows, sort])

  const network = useMemo(() => {
    const sum = (f: (r: PharmacyKpis) => number) => rows.reduce((n, r) => n + f(r), 0)
    const delivered = sum((r) => r.orders.delivered)
    const failed = sum((r) => r.orders.declined + r.orders.cancelledByPharmacy + r.orders.returnedUndelivered)
    const returns = sum((r) => r.returns.requests)
    const outliers = rows.filter((r) => METRICS.some((m) => judge(m.value(r), m, spreads[m.key]) === 'bad')).length
    return { delivered, fill: delivered + failed ? (delivered / (delivered + failed)) * 100 : null, returns: delivered ? (returns / delivered) * 100 : null, revenue: sum((r) => r.revenuePaise), outliers }
  }, [rows, spreads])

  const toggle = (key: string) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' ? 'asc' : (METRICS.find((m) => m.key === key)?.better === 'low' ? 'asc' : 'desc') }))

  const exportCsv = () =>
    downloadCsv(`kdc-pharmacy-kpis-${range.from}-${range.to}.csv`, ['Pharmacy', 'Code', 'City', ...METRICS.map((m) => m.label)], sorted.map((r) => [r.pharmacy.name, r.pharmacy.code, r.pharmacy.city ?? '', ...METRICS.map((m) => {
      const v = m.value(r)
      return v === null ? '' : m.key === 'sales' || m.key === 'revenue' || m.key === 'stock' ? (v / 100).toFixed(2) : v
    })]))

  const sortIcon = (k: string) => (sort.key !== k ? <ArrowUpDown className="size-3 opacity-40" /> : sort.dir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)
  const HIDE = { md: 'hidden md:table-cell', lg: 'hidden lg:table-cell', xl: 'hidden xl:table-cell' }
  if (!LIVE) return <><PageHeader title="Partner KPIs" /><NeedsServer what="Partner KPIs" /></>

  return (
    <>
      <PageHeader
        title="Partner KPIs"
        description="Every active partner pharmacy side by side. Cells well above or below the network average (more than one standard deviation) are highlighted."
        actions={<Button variant="secondary" onClick={exportCsv} disabled={!rows.length}><Download />Export CSV</Button>}
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex rounded-chip bg-white p-0.5 shadow-tile" role="group" aria-label="Range">
          {PRESETS.map((p) => (
            <button key={p.days} type="button" onClick={() => preset(p.days)} aria-pressed={activePreset === p.days} className={cn('rounded-[6px] px-3 py-1.5 text-caption font-medium', activePreset === p.days ? 'bg-brand-600 text-white' : 'text-ink-600 hover:bg-ink-50')}>{p.label}</button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 text-caption text-ink-500">
          <Input type="date" value={range.from} max={range.to} onChange={(e) => apply(e.target.value, range.to)} aria-label="From" className="tnum w-40" />
          to
          <Input type="date" value={range.to} min={range.from} max={todayIst()} onChange={(e) => apply(range.from, e.target.value)} aria-label="To" className="tnum w-40" />
        </div>
        {res.refreshError ? <span className="text-caption text-critical-700">{res.refreshError}</span> : null}
      </div>

      <KpiStrip loading={!res.data && !res.error}>
        {res.data ? (
          <>
            <Kpi label="Orders delivered" value={count(network.delivered)} hint={`${count(rows.length)} partners`} icon={Truck} />
            <Kpi label="Network fill rate" value={network.fill === null ? '—' : pct(network.fill)} icon={Gauge} tone={network.fill !== null && network.fill < 90 ? 'warn' : 'default'} />
            <Kpi label="Network return rate" value={network.returns === null ? '—' : pct(network.returns)} icon={Undo2} />
            <Kpi label="Needs attention" value={count(network.outliers)} hint="partners with a weak outlier" icon={network.outliers ? AlertTriangle : Timer} tone={network.outliers ? 'alert' : 'good'} />
          </>
        ) : null}
      </KpiStrip>

      {res.error ? (
        <Panel><ErrorState message={res.error} onRetry={res.reload} /></Panel>
      ) : !res.data ? (
        <Skeleton className="h-80 w-full rounded-card" />
      ) : !rows.length ? (
        <Panel><EmptyState title="No active partner pharmacies" /></Panel>
      ) : (
        <Panel flush className={cn(res.data.from !== range.from || res.data.to !== range.to ? 'opacity-60' : '')}>
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full min-w-[720px] text-body-sm">
              <caption className="sr-only">Partner pharmacy KPIs, {range.from} to {range.to}</caption>
              <thead>
                <tr className="border-b border-ink-50 text-left text-caption text-ink-400">
                  <th scope="col" className="sticky left-0 z-10 bg-white py-2.5 pl-5 font-medium" aria-sort={sort.key === 'name' ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                    <button type="button" onClick={() => toggle('name')} className="inline-flex items-center gap-1 hover:text-ink-700">Pharmacy{sortIcon('name')}</button>
                  </th>
                  {METRICS.map((m) => (
                    <th key={m.key} scope="col" className={cn('px-3 py-2.5 text-right font-medium whitespace-nowrap', m.hideBelow && HIDE[m.hideBelow])} aria-sort={sort.key === m.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                      <button type="button" onClick={() => toggle(m.key)} title={m.hint} className="inline-flex items-center gap-1 hover:text-ink-700">{m.short ?? m.label}{sortIcon(m.key)}</button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="tnum divide-y divide-ink-50">
                {sorted.map((r) => (
                  <tr key={r.pharmacy.code} className="hover:bg-ink-50/50">
                    <th scope="row" className="sticky left-0 z-10 max-w-[240px] bg-white py-2.5 pl-5 text-left font-normal">
                      <Link href={partnerHref(r.pharmacy.code)} className="block truncate font-medium text-ink-800 hover:text-brand-700 hover:underline">{r.pharmacy.name}</Link>
                      <span className="text-caption text-ink-400">{[r.pharmacy.city, `${count(r.orders.assigned)} open`].filter(Boolean).join(' · ')}</span>
                    </th>
                    {METRICS.map((m) => {
                      const v = m.value(r)
                      const j = judge(v, m, spreads[m.key])
                      return (
                        <td key={m.key} className={cn('px-3 py-2.5 text-right whitespace-nowrap', m.hideBelow && HIDE[m.hideBelow])}>
                          {v === null ? (
                            <span className="text-ink-300" title="Nothing to measure in this range">—</span>
                          ) : (
                            <span className={cn('inline-block rounded px-1.5 py-0.5', j === 'bad' && 'bg-critical-50 font-semibold text-critical-700', j === 'good' && 'bg-vital-50 font-semibold text-vital-700', !j && 'text-ink-700')} title={j ? `${j === 'bad' ? 'Well behind' : 'Well ahead of'} the network average (${m.format(spreads[m.key]!.mean)})` : undefined}>
                              {m.format(v)}
                            </span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-ink-100 bg-ink-50/60 text-caption text-ink-500">
                  <th scope="row" className="sticky left-0 z-10 bg-ink-50 py-2.5 pl-5 text-left font-semibold tracking-wide uppercase">Network average</th>
                  {METRICS.map((m) => {
                    const s = spreads[m.key]
                    return <td key={m.key} className={cn('tnum px-3 py-2.5 text-right', m.hideBelow && HIDE[m.hideBelow])}>{s ? m.format(s.mean) : '—'}</td>
                  })}
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="flex flex-wrap items-center gap-3 border-t border-ink-50 px-5 py-2.5 text-caption text-ink-400">
            <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded bg-vital-100" aria-hidden />Well ahead of the network</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded bg-critical-100" aria-hidden />Well behind</span>
            <span>— nothing to measure in the range. Hover a header for its definition.</span>
          </p>
        </Panel>
      )}
    </>
  )
}
