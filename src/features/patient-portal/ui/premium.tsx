'use client'
/**
 * The patient portal's premium design kit. Every patient page is built from these
 * pieces so the whole portal reads as one product (like the KDC+ app): a hero on
 * each section's landing page, a header on inner pages, white cards with soft
 * layered shadows, a stepper and a sticky summary on every booking flow, and the
 * same timeline, empty state, badges and money formatting everywhere.
 *
 * Tokens come from app/globals.css: brand / ink / vital / caution / critical
 * colours, font-display (Manrope) for headings, rounded-card|tile|ctl|chip,
 * shadow-tile|card|lift|cta. Don't hand-roll page chrome: extend this file instead.
 */
import Link from 'next/link'
import type { ReactNode } from 'react'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

/* ------------------------------------------------------------------ money */

const INR = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 })
/** ₹1,250 / ₹1,250.50, from numbers or the server's decimal strings. */
export const rupees = (v: number | string | null | undefined) => INR.format(Number(v ?? 0) || 0)

/* ------------------------------------------------------------------ page chrome */

/**
 * A section's landing page hero (Book a doctor, Lab tests, Pharmacy, KDC+ Plus…):
 * deep brand gradient, display heading, one line of value, optional search or CTA
 * in `children`, optional illustration/stat on the right in `aside`.
 */
export function PageHero({ eyebrow, title, subtitle, children, aside, tone = 'brand' }: { eyebrow?: string; title: ReactNode; subtitle?: ReactNode; children?: ReactNode; aside?: ReactNode; tone?: 'brand' | 'vital' | 'gold' }) {
  const bg = {
    brand: 'from-brand-900 via-brand-700 to-brand-500',
    vital: 'from-[#0b3b26] via-vital-700 to-vital-500',
    gold: 'from-[#2b1d05] via-[#6b4a0e] to-caution-500',
  }[tone]
  return (
    <section className={cn('relative overflow-hidden rounded-card bg-gradient-to-br p-6 text-white shadow-lift sm:p-8', bg)}>
      <svg aria-hidden viewBox="0 0 600 200" className="pointer-events-none absolute -right-10 bottom-0 h-40 w-[34rem] text-white/10" preserveAspectRatio="none">
        <path d="M0 120 H180 L210 80 L240 160 L275 40 L310 150 L335 110 H600" fill="none" stroke="currentColor" strokeWidth="3" />
      </svg>
      <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="min-w-0">
          {eyebrow ? <p className="text-caption font-semibold tracking-[0.14em] text-white/70 uppercase">{eyebrow}</p> : null}
          <h1 className="mt-1 font-display text-[28px] leading-tight font-extrabold tracking-tight sm:text-[34px]">{title}</h1>
          {subtitle ? <p className="mt-2 max-w-2xl text-body text-white/80">{subtitle}</p> : null}
          {children ? <div className="mt-5">{children}</div> : null}
        </div>
        {aside ? <div className="relative">{aside}</div> : null}
      </div>
    </section>
  )
}

/** An inner page's header: back link, title, subtitle, actions on the right. */
export function PageHeader({ title, subtitle, back, actions, badge }: { title: ReactNode; subtitle?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode; badge?: ReactNode }) {
  return (
    <header className="mb-5">
      {back ? (
        <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-body-sm font-medium text-ink-500 hover:text-brand-700">
          <ChevronLeft className="size-4" />
          {back.label}
        </Link>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-title-lg font-extrabold tracking-tight text-ink-900">{title}</h1>
            {badge}
          </div>
          {subtitle ? <p className="mt-1 text-body-sm text-ink-500">{subtitle}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  )
}

/** The white card every block sits in. `title` adds a header row with an optional action. */
export function Section({ title, description, action, children, className, padded = true }: { title?: ReactNode; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; padded?: boolean }) {
  return (
    <section className={cn('rounded-card bg-white shadow-card', padded && 'p-5 sm:p-6', className)}>
      {title ? (
        <div className={cn('mb-4 flex items-start justify-between gap-3', !padded && 'px-5 pt-5 sm:px-6 sm:pt-6')}>
          <div className="min-w-0">
            <h2 className="font-display text-title-sm font-bold text-ink-900">{title}</h2>
            {description ? <p className="mt-0.5 text-body-sm text-ink-500">{description}</p> : null}
          </div>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  )
}

/** A clickable tile (a doctor, a test, a medicine, a quick action): lifts on hover. */
export function Tile({ href, onClick, children, className, selected }: { href?: string; onClick?: () => void; children: ReactNode; className?: string; selected?: boolean }) {
  const cls = cn(
    'group block rounded-tile bg-white p-4 text-left shadow-tile transition-all duration-150 hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-2 focus-visible:outline-brand-600',
    selected && 'ring-2 ring-brand-600',
    className,
  )
  if (href) return <Link href={href} className={cls}>{children}</Link>
  return (
    <button type="button" onClick={onClick} className={cn(cls, 'w-full')} aria-pressed={selected}>
      {children}
    </button>
  )
}

/* ------------------------------------------------------------------ booking flows */

/** Where the patient is in a multi-step flow (Doctor → Type → Slot → Patient → Pay). */
export function Stepper({ steps, current, incomplete = [] }: { steps: string[]; current: number; /** Earlier steps still to do (e.g. a prescription that doesn't cover the cart): shown open, not ticked. */ incomplete?: number[] }) {
  return (
    <ol className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-card bg-white px-4 py-3 shadow-tile" aria-label="Progress">
      {steps.map((s, i) => {
        const state = i < current ? (incomplete.includes(i) ? 'open' : 'done') : i === current ? 'current' : 'todo'
        return (
          <li key={s} className="flex min-w-0 items-center gap-2" aria-current={state === 'current' ? 'step' : undefined}>
            <span
              className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-full text-caption font-bold',
                state === 'done' && 'bg-vital-600 text-white',
                state === 'open' && 'bg-caution-50 text-caution-700 ring-1 ring-inset ring-caution-200',
                state === 'current' && 'bg-brand-600 text-white shadow-cta',
                state === 'todo' && 'bg-ink-50 text-ink-400',
              )}
            >
              {state === 'done' ? <Check className="size-4" /> : state === 'open' ? '!' : i + 1}
            </span>
            {/* On a phone only the current step is named; the others are their number (still read out). */}
            <span className={cn('truncate text-body-sm', state === 'current' ? 'font-semibold text-ink-900' : state === 'open' ? 'font-medium text-caution-700 max-sm:sr-only' : 'text-ink-500 max-sm:sr-only')}>
              {s}
              {state === 'open' ? <span className="sr-only"> (still to do)</span> : state === 'done' ? <span className="sr-only"> (done)</span> : null}
            </span>
            {i < steps.length - 1 ? <ChevronRight className="size-4 shrink-0 text-ink-200" aria-hidden /> : null}
          </li>
        )
      })}
    </ol>
  )
}

/**
 * Flow page body: form column + sticky summary on the right (stacked on mobile).
 * `mobileBar`: what stays at the bottom of the screen below lg, where the summary is
 * far down the page (the total and the main button).
 */
export function FlowLayout({ children, summary, mobileBar }: { children: ReactNode; summary: ReactNode; mobileBar?: ReactNode }) {
  return (
    <>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="min-w-0 space-y-5">{children}</div>
        <aside className="min-w-0 lg:sticky lg:top-20">{summary}</aside>
      </div>
      {mobileBar ? <div className="sticky bottom-0 z-20 -mx-3 mt-5 border-t border-ink-100 bg-white/95 px-3 py-3 shadow-lift backdrop-blur sm:-mx-4 sm:px-4 lg:hidden">{mobileBar}</div> : null}
    </>
  )
}

export interface SummaryRow {
  label: ReactNode
  value: ReactNode
  tone?: 'default' | 'saving' | 'muted'
}

/** The price summary every flow shows (consultation, lab tests, cart, membership), with the main action under it. */
export function SummaryCard({ title = 'Summary', lead, rows, total, totalLabel = 'To pay', action, note }: { title?: string; lead?: ReactNode; rows: SummaryRow[]; total?: number | string; totalLabel?: string; action?: ReactNode; note?: ReactNode }) {
  return (
    <div className="rounded-card bg-white p-5 shadow-card">
      <h2 className="font-display text-title-sm font-bold text-ink-900">{title}</h2>
      {lead ? <div className="mt-3">{lead}</div> : null}
      <dl className="mt-4 space-y-2 text-body-sm">
        {rows.map((r, i) => (
          <div key={i} className="flex items-baseline justify-between gap-3">
            <dt className={cn('text-ink-500', r.tone === 'muted' && 'text-ink-400')}>{r.label}</dt>
            <dd className={cn('tnum font-medium text-ink-800', r.tone === 'saving' && 'text-vital-700')}>{r.value}</dd>
          </div>
        ))}
      </dl>
      {total !== undefined ? (
        <div className="mt-4 flex items-baseline justify-between border-t border-dashed border-ink-100 pt-4">
          <span className="text-body-sm font-semibold text-ink-700">{totalLabel}</span>
          <span className="tnum font-display text-title-md font-extrabold text-ink-900">{rupees(total)}</span>
        </div>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
      {note ? <p className="mt-3 text-caption text-ink-400">{note}</p> : null}
    </div>
  )
}

/* ------------------------------------------------------------------ status */

export type Tone = 'brand' | 'vital' | 'caution' | 'critical' | 'ink'
const TONE: Record<Tone, string> = {
  brand: 'bg-brand-50 text-brand-700 ring-brand-100',
  vital: 'bg-vital-50 text-vital-700 ring-vital-100',
  caution: 'bg-caution-50 text-caution-700 ring-caution-100',
  critical: 'bg-critical-50 text-critical-700 ring-critical-100',
  ink: 'bg-ink-50 text-ink-600 ring-ink-100',
}
/** A status or label pill. */
export function Badge({ tone = 'ink', children, dot }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-caption font-semibold ring-1 ring-inset', TONE[tone])}>
      {dot ? <span className="size-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  )
}

export interface TimelineStep {
  label: string
  detail?: ReactNode
  at?: ReactNode
  state: 'done' | 'current' | 'todo' | 'failed'
}
/** Order, booking or appointment progress (vertical). */
export function StatusTimeline({ steps }: { steps: TimelineStep[] }) {
  return (
    <ol className="relative space-y-5">
      {steps.map((s, i) => (
        <li key={i} className="relative flex gap-3">
          {i < steps.length - 1 ? <span aria-hidden className={cn('absolute top-7 left-[13px] h-[calc(100%-4px)] w-0.5', s.state === 'done' ? 'bg-vital-500' : 'bg-ink-100')} /> : null}
          <span
            className={cn(
              'relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full ring-4 ring-white',
              s.state === 'done' && 'bg-vital-600 text-white',
              s.state === 'current' && 'bg-brand-600 text-white shadow-cta',
              s.state === 'todo' && 'bg-ink-50 text-ink-300',
              s.state === 'failed' && 'bg-critical-600 text-white',
            )}
          >
            {s.state === 'done' ? <Check className="size-4" /> : <span className="size-2 rounded-full bg-current" />}
          </span>
          <div className="min-w-0 pt-0.5">
            <p className={cn('text-body-sm font-semibold', s.state === 'todo' ? 'text-ink-400' : 'text-ink-900')}>{s.label}</p>
            {s.detail ? <div className="mt-0.5 text-caption text-ink-500">{s.detail}</div> : null}
            {s.at ? <p className="mt-0.5 text-caption text-ink-400 tnum">{s.at}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  )
}

/** Nothing here yet: an icon, a line, and the next thing to do. */
export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-card bg-white px-6 py-12 text-center shadow-tile">
      {icon ? <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 [&_svg]:size-7">{icon}</span> : null}
      <p className="mt-4 font-display text-title-sm font-bold text-ink-900">{title}</p>
      {body ? <p className="mt-1 max-w-md text-body-sm text-ink-500">{body}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

/** A key number with a label (spend, savings, upcoming). */
export function StatTile({ label, value, hint, tone = 'ink' }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  return (
    <div className="rounded-tile bg-white p-4 shadow-tile">
      <p className="text-caption font-medium text-ink-500">{label}</p>
      <p className={cn('mt-1 font-display text-title-md font-extrabold tnum', tone === 'vital' ? 'text-vital-700' : tone === 'brand' ? 'text-brand-700' : 'text-ink-900')}>{value}</p>
      {hint ? <p className="mt-0.5 text-caption text-ink-400">{hint}</p> : null}
    </div>
  )
}

/** A person, doctor or lab: photo when there is one, else initials on a brand tint. */
export function Avatar({ name, src, size = 44 }: { name: string; src?: string | null; size?: number }) {
  const initials = name.replace(/^(Dr\.?\s+)/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover ring-2 ring-white" style={{ width: size, height: size }} />
  ) : (
    <span aria-hidden className="flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-100 to-brand-50 font-display font-bold text-brand-700 ring-2 ring-white" style={{ width: size, height: size, fontSize: size * 0.36 }}>
      {initials || '•'}
    </span>
  )
}

/** Loading placeholders with the card's shape. */
export function CardSkeleton({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn('rounded-card bg-white p-5 shadow-tile', className)} aria-busy>
      <div className="h-5 w-1/3 animate-pulse rounded bg-ink-50" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="mt-3 h-4 animate-pulse rounded bg-ink-50" style={{ width: `${90 - i * 12}%` }} />
      ))}
    </div>
  )
}
