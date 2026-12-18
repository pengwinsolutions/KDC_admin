'use client'
/**
 * Pieces the consultation screens share: consult modes, IST dates and slot times,
 * the doctor tile, date strip and slot grid, stars, and small loading hooks.
 */
import { useCallback, useEffect, useState, type KeyboardEvent } from 'react'
import { Building2, Clock, Languages, Phone, Star, Video } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ApiError, errorText } from '@/lib/api/errors'
import { toDateInput } from '@/lib/format'
import { Avatar, Badge, Tile, rupees } from '../ui/premium'
import { DEFAULT_RULES, getConsultRate, getPlusHeadline, loadCareRules, memberSaving, photoSrc, type CareRules, type ConsultMode, type DayAvailability, type DoctorRow, type Slot } from '@/services/portal/patient-consult'

/* ---------------------------------------------------------------- modes (the app's copy) */

export const MODE: Record<ConsultMode, { label: string; short: string; verb: string; blurb: string; Icon: typeof Video; tag?: string }> = {
  video: { label: 'Video Consultation', short: 'Video', verb: 'Video call', blurb: 'Face-to-face on a secure video call. Best for most conditions needing visual assessment.', Icon: Video, tag: 'Most booked' },
  audio: { label: 'Audio Consultation', short: 'Audio', verb: 'Audio call', blurb: 'A private voice call. Ideal for follow-ups, report reviews and low-bandwidth areas.', Icon: Phone },
  clinic: { label: 'In-Person Consultation', short: 'Clinic', verb: 'Clinic visit', blurb: 'Visit the doctor at the clinic for physical examination and procedures.', Icon: Building2 },
}
/** The types a patient can book now (audio is no longer offered; older audio visits still display via MODE). */
export const BOOKABLE_MODES: ConsultMode[] = ['video', 'clinic']
export const isMode = (m: string | null | undefined): m is ConsultMode => m === 'video' || m === 'audio' || m === 'clinic'
export const modeOf = (m: string): ConsultMode => (isMode(m) ? m : 'video')

/* ---------------------------------------------------------------- dates (IST) */

/** Today's date in IST as YYYY-MM-DD. */
export const todayIst = () => toDateInput(new Date().toISOString())
/** YYYY-MM-DD plus n days. */
export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
const utc = (iso: string) => new Date(`${iso}T00:00:00Z`)
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' })
const WD = fmt({ weekday: 'short' })
const WDL = fmt({ weekday: 'long' })
const DM = fmt({ day: 'numeric', month: 'short' })
const DML = fmt({ day: 'numeric', month: 'long', year: 'numeric' })
const MY = fmt({ month: 'long', year: 'numeric' })
export const weekday = (iso: string) => WD.format(utc(iso))
export const dayNum = (iso: string) => utc(iso).getUTCDate()
/** "Thu, 26 Nov" */
export const shortDate = (iso: string) => `${WD.format(utc(iso))}, ${DM.format(utc(iso))}`
/** "Thursday, 26 November 2026" */
export const longDate = (iso: string) => `${WDL.format(utc(iso))}, ${DML.format(utc(iso))}`
export const monthLabel = (iso: string) => MY.format(utc(iso))
/** "17:30" → "5:30 PM" */
export function clock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`
}
/** "Today, 5:30 PM", "Tomorrow, 10:00 AM" or "Wed, 18 Nov, 9:00 AM". */
export function slotLabel(date: string, time: string): string {
  const t = todayIst()
  const day = date === t ? 'Today' : date === addDays(t, 1) ? 'Tomorrow' : shortDate(date)
  return `${day}, ${clock(time)}`
}
/** The free-cancellation cut-off for a start time, in IST ("4:30 PM"). */
export function freeCancelUntil(startsAt: string, minutes: number): string {
  const d = new Date(new Date(startsAt).getTime() - minutes * 60_000 + 5.5 * 3_600_000)
  return clock(`${d.getUTCHours()}:${d.getUTCMinutes()}`)
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/* ---------------------------------------------------------------- loading */

/**
 * Loads once per `key`; `reload` refetches. `status` is the failed request's HTTP status (404: not found).
 * `stale` is the last good answer, kept while loading and after a failed reload of the same key.
 */
export function useLoad<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ key: string; base: string; data: T | null; last: T | null; error: string | null; status: number | null } | null>(null)
  const [tick, setTick] = useState(0)
  const k = `${key}#${tick}`
  useEffect(() => {
    let live = true
    load().then(
      (data) => live && setState({ key: k, base: key, data, last: data, error: null, status: null }),
      (e) => live && setState((s) => ({ key: k, base: key, data: null, last: s?.base === key ? s.last : null, error: errorText(e), status: e instanceof ApiError ? e.status : null })),
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k])
  const reload = useCallback(() => setTick((t) => t + 1), [])
  const settled = state?.key === k
  return { data: settled ? state.data : null, error: settled ? state.error : null, status: settled ? state.status : null, loading: !settled, reload, stale: state?.last ?? null }
}

/** The server's booking rules (platform fee, cancellation window…). */
export function useCareRules(): CareRules {
  const [rules, setRules] = useState<CareRules>(DEFAULT_RULES)
  useEffect(() => {
    let live = true
    void loadCareRules().then((r) => live && setRules(r))
    return () => {
      live = false
    }
  }, [])
  return rules
}

/** The patient's KDC+ Plus consultation rate, and the headline offer for non-members. */
export function usePlus() {
  const [v, setV] = useState<{ active: boolean; rate: number; headline: number } | null>(null)
  useEffect(() => {
    let live = true
    // Consultations free for members (Settings → memberFreeConsultations): the price shown is ₹0, as booked.
    void Promise.all([getConsultRate(), getPlusHeadline(), loadCareRules()]).then(([r, h, rules]) => live && setV({ active: r.active, rate: r.active && rules.memberFreeConsultations ? 100 : r.consultations, headline: h }))
    return () => {
      live = false
    }
  }, [])
  return v
}

/** Member price as the server bills it: the saving is rounded to the rupee and taken off (₹450 at 25% → ₹337). */
export const memberPrice = (amount: number, pct: number) => amount - memberSaving(amount, pct)

/* ---------------------------------------------------------------- display */

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value.toFixed(1)} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} style={{ width: size, height: size }} className={n <= Math.round(value) ? 'fill-caution-500 text-caution-500' : 'text-ink-200'} aria-hidden />
      ))}
    </span>
  )
}

/** The specialty's name ("Cardiology"), the same wording appointments use. */
export const doctorSpecialty = (d: Pick<DoctorRow, 'specialty'>) => d.specialty?.name ?? d.specialty?.practitionerTitle ?? ''
export const lowestFee = (d: Pick<DoctorRow, 'fees' | 'modes'>) => {
  const f = d.modes.map((m) => d.fees[m] ?? 0).filter((x) => x > 0)
  return f.length ? Math.min(...f) : 0
}

export function NextSlotChip({ d }: { d: Pick<DoctorRow, 'onLeave' | 'nextSlot' | 'availableNow'> }) {
  if (d.onLeave) return <Badge tone="caution">On leave</Badge>
  if (!d.nextSlot) return <Badge tone="ink">No slots soon</Badge>
  return (
    <Badge tone="vital" dot>
      {d.availableNow ? 'Available now · ' : ''}
      {slotLabel(d.nextSlot.date, d.nextSlot.time)}
    </Badge>
  )
}

/** A doctor in the directory: who, how they consult, from what fee, and when they're next free. */
export function DoctorTile({ d, rate = 0 }: { d: DoctorRow; rate?: number }) {
  const from = lowestFee(d)
  const member = memberPrice(from, rate)
  return (
    <Tile href={`/my/doctors/${encodeURIComponent(d.code)}`} className="flex h-full flex-col p-5">
      <div className="flex items-start gap-4">
        <Avatar name={d.name} src={photoSrc(d.photoUrl)} size={60} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-title-sm font-bold text-ink-900 group-hover:text-brand-700">{d.name}</p>
          <p className="truncate text-body-sm text-ink-600">{doctorSpecialty(d)}{d.experienceYears ? ` · ${d.experienceYears} yrs` : ''}</p>
          <p className="truncate text-caption text-ink-400">{[d.qualification, d.hospital].filter(Boolean).join(' · ')}</p>
        </div>
        {d.reviews > 0 ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-caution-50 px-2 py-0.5 text-caption font-bold text-caution-700">
            <Star className="size-3 fill-caution-500 text-caution-500" aria-hidden />
            {Number(d.rating).toFixed(1)}
            <span className="font-medium text-caution-700/70">({d.reviews})</span>
          </span>
        ) : null}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-caption text-ink-500">
        {d.languages.length ? (
          <span className="inline-flex items-center gap-1.5">
            <Languages className="size-3.5 text-ink-400" aria-hidden />
            {d.languages.slice(0, 3).join(', ')}
            {d.languages.length > 3 ? ` +${d.languages.length - 3}` : ''}
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1.5" aria-label={`Consults by ${d.modes.map((m) => MODE[m].short).join(', ')}`}>
          {d.modes.map((m) => {
            const I = MODE[m].Icon
            return (
              <span key={m} title={MODE[m].label} className="grid size-6 place-items-center rounded-full bg-brand-50 text-brand-600">
                <I className="size-3.5" aria-hidden />
              </span>
            )
          })}
        </span>
      </div>
      <div className="mt-auto flex items-end justify-between gap-3 border-t border-ink-50 pt-4">
        <div>
          <p className="text-caption text-ink-400">Starts from</p>
          <p className="flex items-baseline gap-1.5">
            <span className="tnum font-display text-title-sm font-extrabold text-ink-900">{rupees(member)}</span>
            {member !== from ? <span className="tnum text-caption text-ink-300 line-through">{rupees(from)}</span> : null}
          </p>
        </div>
        <NextSlotChip d={d} />
      </div>
    </Tile>
  )
}

/**
 * Arrow keys move between the enabled buttons of one group (a single Tab stop: the roving
 * tabindex pattern); Home and End jump to the ends. Enter or Space picks.
 */
function onRovingKey(e: KeyboardEvent<HTMLElement>) {
  const keys: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
  if (!(e.key in keys) && e.key !== 'Home' && e.key !== 'End') return
  const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-roving]:not(:disabled)')]
  if (!items.length) return
  const at = items.indexOf(document.activeElement as HTMLButtonElement)
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : Math.min(items.length - 1, Math.max(0, (at < 0 ? 0 : at) + keys[e.key]))
  e.preventDefault()
  for (const [i, b] of items.entries()) b.tabIndex = i === next ? 0 : -1
  items[next].focus()
}

/** "Today 25 Nov", "Thu 26 Nov" */
const dayLabel = (iso: string, today: string) => `${iso === today ? 'Today' : iso === addDays(today, 1) ? 'Tomorrow' : weekday(iso)} ${DM.format(utc(iso))}`

/** The next few days with open slots (profile, booking): pick a day. */
export function DateStrip({ days, value, onChange }: { days: DayAvailability[]; value: string | null; onChange: (iso: string) => void }) {
  const today = todayIst()
  const open = days.filter((d) => !d.closed && d.freeSlots > 0)
  const stop = open.find((d) => d.date === value)?.date ?? open[0]?.date
  return (
    <div role="radiogroup" aria-label="Date" onKeyDown={onRovingKey} className="grid grid-cols-[repeat(auto-fill,minmax(68px,1fr))] gap-2">
      {days.map((d) => {
        const off = d.closed || d.freeSlots === 0
        const on = d.date === value
        const state = off ? (d.closed ? 'closed' : 'fully booked') : plural(d.freeSlots, 'slot')
        return (
          <button
            key={d.date}
            type="button"
            role="radio"
            data-roving
            aria-checked={on}
            aria-label={`${dayLabel(d.date, today)}, ${state}`}
            tabIndex={d.date === stop ? 0 : -1}
            disabled={off}
            onClick={() => onChange(d.date)}
            className={cn(
              'flex min-w-0 flex-col items-center rounded-tile px-1.5 py-2.5 text-center transition-all focus-visible:outline-2 focus-visible:outline-brand-600',
              on ? 'bg-brand-600 text-white shadow-cta' : off ? 'cursor-not-allowed bg-ink-50/60 text-ink-300' : 'bg-white text-ink-800 shadow-tile ring-1 ring-ink-50 hover:-translate-y-0.5 hover:ring-brand-200',
            )}
          >
            <span className={cn('text-caption font-semibold', on ? 'text-white/80' : 'text-ink-400')} aria-hidden>{d.date === today ? 'Today' : weekday(d.date)}</span>
            <span className="tnum font-display text-title-md font-extrabold" aria-hidden>{dayNum(d.date)}</span>
            <span className={cn('text-micro font-semibold', on ? 'text-white/85' : off ? 'text-ink-300' : 'text-vital-700')} aria-hidden>{off ? (d.closed ? 'Closed' : 'Full') : `${d.freeSlots} slots`}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Slots as pills grouped Morning / Afternoon / Evening: one radio group (one Tab stop), arrow keys between times. */
export function SlotGrid({ slots, value, onChange }: { slots: Slot[]; value: string | null; onChange: (time: string) => void }) {
  const periods = (['Morning', 'Afternoon', 'Evening'] as const).map((p) => ({ p, list: slots.filter((s) => s.period === p) })).filter((g) => g.list.length)
  const open = slots.filter((s) => s.available)
  const stop = open.find((s) => s.time === value)?.time ?? open[0]?.time
  return (
    <div className="space-y-5">
      <div role="radiogroup" aria-label="Time" onKeyDown={onRovingKey} className="space-y-5">
        {periods.map(({ p, list }) => (
          <div key={p} role="group" aria-label={`${p}, ${plural(list.filter((s) => s.available).length, 'slot')} open`}>
            <p className="mb-2 flex items-center gap-2 text-caption font-bold tracking-wide text-ink-400 uppercase" aria-hidden>
              <Clock className="size-3.5" aria-hidden />
              {p}
              <span className="font-medium normal-case tracking-normal">· {plural(list.filter((s) => s.available).length, 'slot')} open</span>
            </p>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2">
              {list.map((s) => {
                const on = s.time === value
                return (
                  <button
                    key={s.time}
                    type="button"
                    role="radio"
                    data-roving
                    aria-checked={on}
                    aria-label={s.available ? clock(s.time) : `${clock(s.time)}, booked`}
                    tabIndex={s.time === stop ? 0 : -1}
                    disabled={!s.available}
                    onClick={() => onChange(s.time)}
                    className={cn(
                      'tnum h-10 min-w-0 rounded-full text-body-sm font-semibold transition-all focus-visible:outline-2 focus-visible:outline-brand-600',
                      on ? 'bg-brand-600 text-white shadow-cta' : s.available ? 'bg-white text-ink-800 ring-1 ring-ink-100 hover:ring-brand-300 hover:text-brand-700' : 'cursor-not-allowed bg-ink-50 text-ink-300 line-through',
                    )}
                  >
                    {clock(s.time)}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-4 text-caption text-ink-500" aria-hidden>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-full bg-brand-600" /> Selected</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-full bg-white ring-1 ring-ink-200" /> Available</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded-full bg-ink-50" /> Booked</span>
      </div>
    </div>
  )
}

/** Skeleton with the slot grid's shape. */
export function SlotSkeleton() {
  return (
    <div className="space-y-3" aria-busy>
      <div className="h-3 w-24 animate-pulse rounded bg-ink-50" />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2">
        {Array.from({ length: 12 }, (_, i) => <div key={i} className="h-10 animate-pulse rounded-full bg-ink-50" />)}
      </div>
    </div>
  )
}

export function DateSkeleton({ n = 7 }: { n?: number }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(68px,1fr))] gap-2" aria-busy>
      {Array.from({ length: n }, (_, i) => <div key={i} className="h-[84px] animate-pulse rounded-tile bg-ink-50" />)}
    </div>
  )
}

export function DoctorTileSkeleton() {
  return (
    <div className="rounded-tile bg-white p-5 shadow-tile" aria-busy>
      <div className="flex gap-4">
        <div className="size-[60px] animate-pulse rounded-full bg-ink-50" />
        <div className="flex-1 space-y-2 pt-1">
          <div className="h-4 w-2/3 animate-pulse rounded bg-ink-50" />
          <div className="h-3 w-1/2 animate-pulse rounded bg-ink-50" />
          <div className="h-3 w-3/4 animate-pulse rounded bg-ink-50" />
        </div>
      </div>
      <div className="mt-4 h-3 w-1/2 animate-pulse rounded bg-ink-50" />
      <div className="mt-5 flex justify-between border-t border-ink-50 pt-4">
        <div className="h-8 w-20 animate-pulse rounded bg-ink-50" />
        <div className="h-6 w-32 animate-pulse rounded-full bg-ink-50" />
      </div>
    </div>
  )
}
