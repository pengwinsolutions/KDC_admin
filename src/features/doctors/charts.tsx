'use client'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { count, rupee, rupeeCompact } from '@/lib/format'

/** The panel's chart blue (as kdc-store/charts); one series per chart, so the panel title names it. */
const SERIES = '#0068C8'
const axis = { fontSize: 11, fill: '#657E94' }
const monthLabel = (m: string) => new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit' }).format(new Date(`${m}-15T12:00:00+05:30`))

function Tip({ active, payload, lines }: { active?: boolean; payload?: { payload?: Record<string, unknown> }[]; lines: (row: Record<string, unknown>) => { label: string; value: string }[] }) {
  const row = payload?.[0]?.payload
  if (!active || !row) return null
  return (
    <div className="rounded-chip bg-white px-3 py-2 text-caption shadow-lift">
      <div className="mb-1 font-medium text-ink-700">{String(row.label)}</div>
      {lines(row).map((l) => (
        <div key={l.label} className="flex justify-between gap-4 text-ink-500">
          {l.label}
          <span className="tnum font-medium text-ink-800">{l.value}</span>
        </div>
      ))}
    </div>
  )
}

/** The doctor's share (after commission) per month; hover shows the full breakdown. */
export function EarningsByMonth({ data, height = 220 }: { data: { month: string; consults: number; gross: number; commission: number; net: number; tds: number; paidOut: number }[]; height?: number }) {
  const rows = data.map((d) => ({ ...d, label: monthLabel(d.month) }))
  return (
    <div style={{ height }} role="img" aria-label={`Doctor’s share by month, ${rows.length} months`}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
        <BarChart data={rows} margin={{ top: 6, right: 4, bottom: 0, left: 0 }} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke="#EDF2F7" />
          <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
          <YAxis tick={axis} axisLine={false} tickLine={false} tickFormatter={rupeeCompact} width={48} />
          <Tooltip
            cursor={{ fill: '#EDF2F7' }}
            content={<Tip lines={(r) => [{ label: 'Gross fees', value: rupee(Number(r.gross)) }, { label: 'Commission', value: `−${rupee(Number(r.commission))}` }, { label: 'Doctor’s share', value: rupee(Number(r.net)) }, { label: 'TDS', value: rupee(Number(r.tds)) }, { label: 'Paid out', value: rupee(Number(r.paidOut)) }, { label: 'Consults', value: count(Number(r.consults)) }]} />}
          />
          <Bar dataKey="net" name="Doctor’s share" fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Average rating left each month (1–5); months without ratings leave a gap. */
export function RatingTrend({ data, height = 180 }: { data: { month: string; ratings: number; avgRating: number | null }[]; height?: number }) {
  const rows = data.map((d) => ({ ...d, label: monthLabel(d.month) }))
  return (
    <div style={{ height }} role="img" aria-label="Average rating by month">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 500, height }}>
        <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="#EDF2F7" />
          <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
          <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={axis} axisLine={false} tickLine={false} width={28} />
          <Tooltip cursor={{ stroke: '#C9D6E2' }} content={<Tip lines={(r) => [{ label: 'Average', value: r.avgRating === null ? 'No ratings' : Number(r.avgRating).toFixed(2) }, { label: 'Ratings', value: count(Number(r.ratings)) }]} />} />
          <Line type="monotone" dataKey="avgRating" name="Average rating" stroke={SERIES} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: '#fff', fill: SERIES }} connectNulls={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Completed consultations per month. */
export function ConsultsByMonth({ data, height = 180 }: { data: { month: string; consults: number; noShows: number; cancelled: number }[]; height?: number }) {
  const rows = data.map((d) => ({ ...d, label: monthLabel(d.month) }))
  return (
    <div style={{ height }} role="img" aria-label="Completed consultations by month">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 500, height }}>
        <BarChart data={rows} margin={{ top: 6, right: 4, bottom: 0, left: 0 }} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke="#EDF2F7" />
          <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
          <YAxis tick={axis} axisLine={false} tickLine={false} allowDecimals={false} width={32} />
          <Tooltip cursor={{ fill: '#EDF2F7' }} content={<Tip lines={(r) => [{ label: 'Completed', value: count(Number(r.consults)) }, { label: 'No-shows', value: count(Number(r.noShows)) }, { label: 'Cancelled', value: count(Number(r.cancelled)) }]} />} />
          <Bar dataKey="consults" name="Completed" fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
