/** Display formatting. Everything is en-IN and Asia/Kolkata so figures read the same on any machine. */

const TZ = 'Asia/Kolkata'
const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })

/** ₹ with Indian digit grouping: ₹12,34,567. */
export const rupee = (n: number) => `${n < 0 ? '−' : ''}₹${inr.format(Math.abs(Math.round(n)))}`

/** Short rupee figure for tiles and axes: ₹4.2 L, ₹1.3 Cr. */
export function rupeeCompact(n: number) {
  const abs = Math.abs(n)
  const sign = n < 0 ? '−' : ''
  if (abs >= 1e7) return `${sign}₹${trim(abs / 1e7)} Cr`
  if (abs >= 1e5) return `${sign}₹${trim(abs / 1e5)} L`
  if (abs >= 1e3) return `${sign}₹${trim(abs / 1e3)}K`
  return rupee(n)
}

const trim = (n: number) => n.toFixed(n >= 100 ? 0 : 1).replace(/\.0$/, '')

export const count = (n: number) => inr.format(n)
export const percent = (n: number, digits = 0) => `${n.toFixed(digits)}%`

/* en-IN abbreviates September as "Sept"; the mobile apps print "Sep". */
const dayPart = new Intl.DateTimeFormat('en-US', { day: '2-digit', timeZone: TZ })
const monthPart = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: TZ })
const yearPart = new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: TZ })
const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: TZ })

export const date = (iso?: string | null) => (iso ? `${dayMonth(iso)} ${yearPart.format(new Date(iso))}` : '—')
export const dayMonth = (iso: string) => `${dayPart.format(new Date(iso))} ${monthPart.format(new Date(iso))}`
export const time = (iso?: string | null) => (iso ? timeFmt.format(new Date(iso)).toUpperCase() : '—')
export const dateTime = (iso?: string | null) => (iso ? `${date(iso)}, ${time(iso)}` : '—')

export const initials = (name: string) =>
  name
    .replace(/^Dr\.\s*/, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()

/** "submitted_for_review" -> "Submitted for review" */
export const humanize = (s: string) => {
  const spaced = s.replace(/[_-]+/g, ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/** "2026-10-05" for <input type="date">, in IST. */
export const toDateInput = (iso: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))

/** "17:30" for <input type="time">, in IST. */
export const toTimeInput = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))

/** Combines the two inputs above back into an ISO instant. */
export const fromDateTimeInputs = (d: string, t: string) => new Date(`${d}T${t}:00+05:30`).toISOString()
