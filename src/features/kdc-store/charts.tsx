'use client'
import Link from 'next/link'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { count, dayMonth, rupee, rupeeCompact } from '@/lib/format'
import { cn } from '@/lib/utils'

/** The panel's chart blue (as components/charts/kit); one series per chart, so no legend box: the panel title names it. */
const SERIES = '#0068C8'
const axis = { fontSize: 11, fill: '#657E94' }

interface TipProps {
  active?: boolean
  payload?: { payload?: Record<string, unknown> }[]
  lines: (row: Record<string, unknown>) => { label: string; value: string }[]
  title: (row: Record<string, unknown>) => string
}

function Tip({ active, payload, lines, title }: TipProps) {
  const row = payload?.[0]?.payload
  if (!active || !row) return null
  return (
    <div className="rounded-chip bg-white px-3 py-2 text-caption shadow-lift">
      <div className="mb-1 font-medium text-ink-700">{title(row)}</div>
      {lines(row).map((l) => (
        <div key={l.label} className="flex justify-between gap-4 text-ink-500">
          {l.label}
          <span className="tnum font-medium text-ink-800">{l.value}</span>
        </div>
      ))}
    </div>
  )
}

/** Delivered order value per day (hover: value and orders). */
export function SalesByDay({ data, height = 220 }: { data: { date: string; orders: number; value: number }[]; height?: number }) {
  const rows = data.map((d) => ({ ...d, label: dayMonth(`${d.date}T12:00:00+05:30`) }))
  return (
    <div style={{ height }} role="img" aria-label={`Sales by day, ${rows.length} days`}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
        <BarChart data={rows} margin={{ top: 6, right: 4, bottom: 0, left: 0 }} barCategoryGap="18%">
          <CartesianGrid vertical={false} stroke="#EDF2F7" />
          <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} minTickGap={24} />
          <YAxis tick={axis} axisLine={false} tickLine={false} tickFormatter={rupeeCompact} width={48} />
          <Tooltip cursor={{ fill: '#EDF2F7' }} content={<Tip title={(r) => String(r.label)} lines={(r) => [{ label: 'Sales', value: rupee(Number(r.value)) }, { label: 'Orders', value: count(Number(r.orders)) }]} />} />
          <Bar dataKey="value" name="Sales" fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Posted receipt value per week (hover: value and receipts). */
export function PurchasesByWeek({ data, height = 220 }: { data: { weekStart: string; receipts: number; value: number }[]; height?: number }) {
  const rows = data.map((d) => ({ ...d, label: dayMonth(`${d.weekStart}T12:00:00+05:30`) }))
  return (
    <div style={{ height }} role="img" aria-label={`Purchases by week, ${rows.length} weeks`}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 400, height }}>
        <BarChart data={rows} margin={{ top: 6, right: 4, bottom: 0, left: 0 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="#EDF2F7" />
          <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} minTickGap={18} />
          <YAxis tick={axis} axisLine={false} tickLine={false} tickFormatter={rupeeCompact} width={48} />
          <Tooltip cursor={{ fill: '#EDF2F7' }} content={<Tip title={(r) => `Week of ${String(r.label)}`} lines={(r) => [{ label: 'Received', value: rupee(Number(r.value)) }, { label: 'Receipts', value: count(Number(r.receipts)) }]} />} />
          <Bar dataKey="value" name="Purchases" fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

const HEALTH_TONE = { ok: 'bg-vital-500', expiring: 'bg-brand-400', low: 'bg-caution-400', out: 'bg-critical-500' } as const

/**
 * Stock health as one segmented bar (status colours, 2px gaps) with a labelled legend
 * row under it: each segment's word and count, linking to the filtered inventory.
 */
export function HealthBar({ segments }: { segments: { key: keyof typeof HEALTH_TONE; label: string; value: number; href: string }[] }) {
  const total = segments.reduce((t, s) => t + s.value, 0) || 1
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-ink-50" role="img" aria-label={segments.map((s) => `${s.label} ${s.value}`).join(', ')}>
        {segments.filter((s) => s.value > 0).map((s) => <div key={s.key} className={cn('h-full first:rounded-l-full last:rounded-r-full', HEALTH_TONE[s.key])} style={{ width: `${(s.value / total) * 100}%` }} title={`${s.label}: ${s.value}`} />)}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        {segments.map((s) => (
          <li key={s.key}>
            <Link href={s.href} className="group flex items-center gap-2 text-caption text-ink-500 hover:text-ink-800">
              <span className={cn('size-2 shrink-0 rounded-full', HEALTH_TONE[s.key])} aria-hidden />
              <span className="truncate">{s.label}</span>
              <span className="tnum ml-auto font-semibold text-ink-800 group-hover:underline">{count(s.value)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
