'use client'
import * as React from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { rupee, rupeeCompact, count } from '@/lib/format'

/**
 * Chart colours. Red and green stay reserved for status and gold for KDC+ Plus,
 * so the streams are told apart with blue, light blue and ink, always with a legend.
 */
export const STREAM_COLORS: Record<string, string> = { Consultations: '#0068C8', Pharmacy: '#54A3FA', Diagnostics: '#425D77', Membership: '#C9A646' }
/** What a revenue stream is called on screen: the API's `Membership` stream is KDC+ Plus subscriptions. */
export const streamLabel = (name: string) => (name === 'Membership' ? 'Subscriptions' : name)

const axis = { fontSize: 11, fill: '#657E94' }

type Formatter = (n: number) => string
interface TipEntry { name?: string; value?: number; color?: string; dataKey?: unknown }

function ChartTooltip({ active, label, payload, format }: { active?: boolean; label?: unknown; payload?: TipEntry[]; format: Formatter }) {
  if (!active || !payload?.length) return null
  const total = payload.reduce((s, p) => s + Number(p.value ?? 0), 0)
  return (
    <div className="rounded-chip bg-white px-3 py-2 text-caption shadow-lift">
      <div className="mb-1 font-medium text-ink-700">{String(label)}</div>
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="flex items-center gap-2 text-ink-500">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          {p.name}
          <span className="tnum ml-auto pl-4 font-medium text-ink-800">{format(Number(p.value ?? 0))}</span>
        </div>
      ))}
      {payload.length > 1 ? (
        <div className="mt-1 flex justify-between border-t border-ink-50 pt-1 font-medium text-ink-800">
          Total <span className="tnum">{format(total)}</span>
        </div>
      ) : null}
    </div>
  )
}

export function Legend({ items }: { items: { name: string; color: string }[] }) {
  return (
    <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1">
      {items.map((i) => (
        <span key={i.name} className="flex items-center gap-1.5 text-caption text-ink-500">
          <span className="size-2 rounded-full" style={{ background: i.color }} />
          {i.name}
        </span>
      ))}
    </div>
  )
}

/** Stacked revenue by stream over time. */
export function StreamArea({ data, height = 260 }: { data: Record<string, string | number>[]; height?: number }) {
  const series = Object.keys(STREAM_COLORS)
  // Only streams with money are drawn: an empty stream stacked on top would trace the others' outline in its colour.
  const drawn = series.filter((key) => data.some((d) => Number(d[key] ?? 0) > 0))
  return (
    <>
      <Legend items={series.map((name) => ({ name: streamLabel(name), color: STREAM_COLORS[name] }))} />
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
          <AreaChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
            <defs>
              {drawn.map((key) => (
                <linearGradient key={key} id={`fill-${key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={STREAM_COLORS[key]} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={STREAM_COLORS[key]} stopOpacity={0.02} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid vertical={false} stroke="#EDF2F7" strokeDasharray="4 4" />
            <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} minTickGap={34} />
            <YAxis tick={axis} axisLine={false} tickLine={false} tickFormatter={rupeeCompact} width={52} />
            <Tooltip content={<ChartTooltip format={rupee} />} cursor={{ stroke: '#BBC8D5', strokeWidth: 1 }} />
            {drawn.map((key) => (
              <Area key={key} dataKey={key} name={streamLabel(key)} stackId="1" type="monotone" stroke={STREAM_COLORS[key]} strokeWidth={2.5} fill={`url(#fill-${key})`} dot={false} activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}

/** Horizontal ranked bars: one measure, one colour, value labels at the end. */
export function RankedBars({ data, format = count, height, color = '#0068C8' }: { data: { name: string; value: number }[]; format?: Formatter; height?: number; color?: string }) {
  const h = height ?? Math.max(120, data.length * 34 + 8)
  return (
    <div style={{ height: h }}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 400, height: h }}>
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 56, bottom: 0, left: 0 }} barCategoryGap={9}>
          <defs>
            <linearGradient id={`bar-${color.slice(1)}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={color} stopOpacity={0.75} />
              <stop offset="100%" stopColor={color} stopOpacity={1} />
            </linearGradient>
          </defs>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" width={136} tick={{ ...axis, fill: '#425D77' }} axisLine={false} tickLine={false} />
          <Tooltip content={<ChartTooltip format={format} />} cursor={{ fill: '#EDF2F7' }} />
          <Bar dataKey="value" name="Value" fill={`url(#bar-${color.slice(1)})`} radius={[0, 8, 8, 0]} maxBarSize={20} background={{ fill: '#F3F6FA', radius: 8 }} isAnimationActive={false} label={{ position: 'right', fontSize: 11, fill: '#425D77', formatter: (v: unknown) => format(Number(v)) }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/**
 * Donut with a figure in the middle and a legend with each slice's share.
 * Empty data draws a grey ring and says so.
 */
export function Donut({ data, center, centerLabel, size = 148, format = count, stacked }: { data: { name: string; value: number; color: string }[]; center: string; centerLabel: string; size?: number; format?: Formatter; stacked?: boolean }) {
  const shown = data.filter((d) => d.value > 0)
  const total = shown.reduce((s, d) => s + d.value, 0)
  const ring = Math.round(size * 0.13)
  return (
    <div className={stacked ? 'flex flex-col items-center gap-4' : 'flex flex-wrap items-center gap-5'}>
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: size, height: size }}>
          <PieChart>
            <Pie data={shown.length ? shown : [{ name: 'None', value: 1, color: '#EDF2F7' }]} dataKey="value" innerRadius={size / 2 - ring - 6} outerRadius={size / 2 - 2} paddingAngle={shown.length > 1 ? 3 : 0} cornerRadius={shown.length > 1 ? 4 : 0} stroke="none" isAnimationActive={false}>
              {(shown.length ? shown : [{ name: 'None', color: '#EDF2F7' }]).map((d) => <Cell key={d.name} fill={d.color} />)}
            </Pie>
            {shown.length ? <Tooltip content={<ChartTooltip format={format} />} /> : null}
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="tnum font-display text-[19px] leading-6 font-extrabold text-ink-900">{center}</div>
            <div className="text-micro text-ink-400">{centerLabel}</div>
          </div>
        </div>
      </div>
      <ul className={stacked ? 'w-full space-y-2' : 'min-w-[150px] flex-1 space-y-2'}>
        {data.map((d) => (
          <li key={d.name} className="flex items-center gap-2 text-caption">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: d.color }} />
            <span className="truncate text-ink-500">{d.name}</span>
            <span className="tnum ml-auto font-semibold text-ink-800">{format(d.value)}</span>
            <span className="tnum w-10 text-right text-ink-400">{total ? `${Math.round((d.value / total) * 100)}%` : '—'}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
