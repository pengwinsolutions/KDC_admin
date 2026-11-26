'use client'
import Link from 'next/link'
import { useCallback, useState } from 'react'
import { Boxes, CircleCheck, Clock3, HandCoins, PackageCheck, Percent, Timer, Undo2, Wallet, XCircle } from 'lucide-react'
import { Panel } from '@/components/data/primitives'
import { Input, Label } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { count, toDateInput } from '@/lib/format'
import { cn } from '@/lib/utils'
import { getKpis, type PharmacyKpis } from '@/services/portal/finance'
import { paise } from '@/services/portal/returns'
import { Kpi, KpiStrip } from '../../kdc-store/ui'
import { useCan } from '../wave5-ui'

const daysAgo = (n: number) => toDateInput(new Date(Date.now() - n * 86_400_000).toISOString())
const pctText = (v: number | null) => (v === null ? '—' : `${v.toLocaleString('en-IN', { maximumFractionDigits: 1 })}%`)
const minutes = (v: number | null) => (v === null ? '—' : v >= 90 ? `${(v / 60).toLocaleString('en-IN', { maximumFractionDigits: 1 })} h` : `${v.toLocaleString('en-IN', { maximumFractionDigits: 1 })} min`)
/** Whole rupees for headline money (the statements carry the paise). */
const rupeesWhole = (p: number) => paise(Math.round(p / 100) * 100).replace(/\.00$/, '')

const PRESETS = [
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
]

/** A rate as a thin meter under its tile (one hue; the number carries the meaning). */
function Meter({ value }: { value: number | null }) {
  return (
    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-ink-50" aria-hidden>
      {value !== null ? <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /> : null}
    </div>
  )
}

function RateTile({ label, value, hint, icon, upIsGood = true }: { label: string; value: number | null; hint: string; icon: React.ComponentType<{ className?: string }>; upIsGood?: boolean }) {
  const tone = value === null ? 'default' : upIsGood ? (value < 80 ? 'warn' : 'default') : value > 20 ? 'warn' : 'default'
  return <Kpi label={label} value={<>{pctText(value)}<Meter value={value} /></>} hint={hint} icon={icon} tone={tone} />
}

/** Top medicines by packs delivered: a ranked bar list (value labels at the end; hover shows revenue). */
function TopMedicines({ rows }: { rows: PharmacyKpis['topMedicines'] }) {
  const max = Math.max(1, ...rows.map((r) => r.units))
  if (!rows.length) return <p className="py-4 text-body-sm text-ink-500">No medicines delivered in this period.</p>
  return (
    <ol className="space-y-2" aria-label="Top medicines by packs delivered">
      {rows.map((r, i) => (
        <li key={r.medicineCode} className="group grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-3" title={`${r.name}: ${r.units} packs · ${paise(r.revenuePaise)}`}>
          <span className="tnum text-caption text-ink-400">{i + 1}</span>
          <div className="min-w-0">
            <Link href={`/pharmacy-portal/inventory/${encodeURIComponent(r.medicineCode)}`} className="block truncate text-body-sm text-ink-800 hover:underline">{r.name}</Link>
            <div className="mt-1 h-2 w-full rounded-r-[4px] bg-transparent">
              <div className="h-2 rounded-r-[4px] bg-[#0068C8] transition-opacity group-hover:opacity-80" style={{ width: `${(r.units / max) * 100}%` }} />
            </div>
          </div>
          <span className="tnum text-right text-caption">
            <span className="block font-semibold text-ink-800">{count(r.units)}</span>
            <span className="text-ink-400">{rupeesWhole(r.revenuePaise)}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

/** Order outcomes in the range as one segmented bar with a legend (delivered vs the ways an order was lost). */
function Outcomes({ o }: { o: PharmacyKpis['orders'] }) {
  const segs = [
    { label: 'Delivered', value: o.delivered, cls: 'bg-vital-500' },
    { label: 'Declined', value: o.declined, cls: 'bg-caution-400' },
    { label: 'Cancelled by you', value: o.cancelledByPharmacy, cls: 'bg-critical-500' },
    { label: 'Returned undelivered', value: o.returnedUndelivered, cls: 'bg-ink-300' },
  ]
  const total = segs.reduce((t, s) => t + s.value, 0)
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-ink-50" role="img" aria-label={segs.map((s) => `${s.label} ${s.value}`).join(', ')}>
        {total ? segs.filter((s) => s.value > 0).map((s) => <div key={s.label} className={cn('h-full first:rounded-l-full last:rounded-r-full', s.cls)} style={{ width: `${(s.value / total) * 100}%` }} title={`${s.label}: ${s.value}`} />) : null}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
        {segs.map((s) => (
          <li key={s.label} className="flex items-center gap-2 text-caption text-ink-500">
            <span className={cn('size-2 shrink-0 rounded-full', s.cls)} aria-hidden />
            <span className="truncate">{s.label}</span>
            <span className="tnum ml-auto font-semibold text-ink-800">{count(s.value)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-caption text-ink-400">{count(o.assigned)} order{o.assigned === 1 ? '' : 's'} assigned to you in the period.</p>
    </div>
  )
}

/**
 * The store's performance for a date range (GET /pharmacy-portal/kpis, dashboard.view):
 * fill, decline, speed, on-time and return rates, sales and revenue, stock value (at cost
 * with inventory.costs) and the top medicines. `compact` is the Overview's strip
 * (last 30 days, link to Insights); the full board has the date range and the panels.
 */
export function KpiBoard({ compact = false }: { compact?: boolean }) {
  const { can } = useCan()
  const [from, setFrom] = useState(() => daysAgo(29))
  const [to, setTo] = useState(() => daysAgo(0))
  const valid = Boolean(from && to && from <= to)
  const fetcher = useCallback(() => (valid ? getKpis(from, to) : Promise.resolve(null)), [from, to, valid])
  const res = useResource(fetcher, `${from}:${to}`, { keepOnError: true })
  const k = res.data
  const preset = (days: number) => {
    setFrom(daysAgo(days - 1))
    setTo(daysAgo(0))
  }

  const tiles = k ? (
    <>
      <RateTile label="Fill rate" value={k.fillRatePct} hint={`${k.orders.delivered} delivered${k.unitFillRatePct !== null && k.unitFillRatePct < 100 ? ` · packs ${pctText(k.unitFillRatePct)}` : ''}`} icon={CircleCheck} />
      <RateTile label="Decline rate" value={k.declineRatePct} hint={`${k.orders.declined} handed back`} icon={XCircle} upIsGood={false} />
      <RateTile label="On time" value={k.onTimePct} hint="Within the delivery window" icon={Clock3} />
      <Kpi label="Avg. accept / pack" value={<span className="whitespace-nowrap">{minutes(k.avgAcceptMinutes)} <span className="text-ink-300">/</span> {minutes(k.avgPackMinutes)}</span>} hint="Assigned → accepted → packed" icon={Timer} />
    </>
  ) : null
  const money = k ? (
    <>
      <Kpi label="Sales" value={rupeesWhole(k.salesPaise)} hint="Delivered orders, incl. delivery" icon={HandCoins} />
      <Kpi label="Revenue" value={rupeesWhole(k.revenuePaise)} hint={k.creditNotesPaise ? `After ${rupeesWhole(k.creditNotesPaise)} of credit notes` : 'Medicines, after member savings'} icon={Wallet} />
      <RateTile label="Returns" value={k.returns.ratePct} hint={`${k.returns.requests} request${k.returns.requests === 1 ? '' : 's'} on ${k.returns.orders} order${k.returns.orders === 1 ? '' : 's'}`} icon={Undo2} upIsGood={false} />
      <Kpi
        label={can('inventory.costs') && k.stock.valueAtCostPaise !== undefined && k.stock.valueAtCostPaise !== null ? 'Stock value at cost' : 'Stock value at MRP'}
        value={rupeesWhole(can('inventory.costs') && typeof k.stock.valueAtCostPaise === 'number' ? k.stock.valueAtCostPaise : k.stock.valueAtMrpPaise)}
        hint={`${count(k.stock.units)} units${can('inventory.costs') && typeof k.stock.valueAtCostPaise === 'number' ? ` · MRP ${rupeesWhole(k.stock.valueAtMrpPaise)}` : ''}`}
        icon={Boxes}
      />
    </>
  ) : null

  if (compact) {
    return (
      <>
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h2 className="text-micro font-semibold tracking-wide text-ink-400 uppercase">Last 30 days</h2>
          <Link href="/pharmacy-portal/insights" className="text-caption font-medium text-brand-700 hover:underline">All insights</Link>
        </div>
        {res.error ? <p className="mb-4 text-caption text-ink-400">Performance figures aren’t available: {res.error}</p> : <KpiStrip cols={4} loading={!k}>{tiles}</KpiStrip>}
        <div className="mb-4" />
      </>
    )
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex gap-1" role="group" aria-label="Quick ranges">
          {PRESETS.map((p) => {
            const active = from === daysAgo(p.days - 1) && to === daysAgo(0)
            return (
              <button key={p.days} type="button" onClick={() => preset(p.days)} aria-pressed={active} className={cn('h-9 rounded-chip px-3 text-caption font-medium ring-1 ring-inset transition-colors', active ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink-600 ring-ink-100 hover:bg-ink-50')}>
                {p.label}
              </button>
            )
          })}
        </div>
        <div>
          <Label htmlFor="kpi-from">From</Label>
          <Input id="kpi-from" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="tnum w-auto" />
        </div>
        <div>
          <Label htmlFor="kpi-to">To</Label>
          <Input id="kpi-to" type="date" value={to} min={from || undefined} max={daysAgo(0)} onChange={(e) => setTo(e.target.value)} className="tnum w-auto" />
        </div>
        {!valid ? <p className="pb-2 text-caption text-critical-700" role="alert">Choose a start date on or before the end date.</p> : null}
        {res.refreshError ? <p className="pb-2 text-caption text-critical-700" role="alert">{res.refreshError}</p> : null}
      </div>
      {res.error ? <p role="alert" className="mb-4 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">{res.error}</p> : null}
      <h2 className="mb-2 text-micro font-semibold tracking-wide text-ink-400 uppercase">Service</h2>
      <KpiStrip cols={4} loading={valid && !k && !res.error}>{tiles}</KpiStrip>
      <h2 className="mt-4 mb-2 text-micro font-semibold tracking-wide text-ink-400 uppercase">Money and stock</h2>
      <KpiStrip cols={4} loading={valid && !k && !res.error}>{money}</KpiStrip>
      {k ? (
        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <Panel title="Top medicines" description="By packs delivered; revenue under each.">
            <TopMedicines rows={k.topMedicines} />
          </Panel>
          <Panel title="Order outcomes" description="Fill rate = delivered ÷ (delivered + declined + cancelled by you + returned undelivered).">
            <Outcomes o={k.orders} />
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-ink-50 pt-3 text-caption text-ink-500">
              <div className="flex items-center gap-2"><PackageCheck className="size-4 text-ink-300" aria-hidden />Pack fill {pctText(k.unitFillRatePct)}</div>
              <div className="flex items-center gap-2"><Percent className="size-4 text-ink-300" aria-hidden />Credit notes {rupeesWhole(k.creditNotesPaise)}</div>
            </div>
          </Panel>
        </div>
      ) : null}
    </>
  )
}
