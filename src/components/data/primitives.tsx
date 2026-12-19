import * as React from 'react'
import { AlertTriangle, Inbox, RotateCw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { humanize, initials } from '@/lib/format'
import { Button } from '@/components/ui/button'

export type Tone = 'success' | 'pending' | 'info' | 'neutral' | 'danger' | 'gold'

const TONES: Record<Tone, { pill: string; dot: string }> = {
  success: { pill: 'bg-vital-50 text-vital-700', dot: 'bg-vital-600' },
  pending: { pill: 'bg-caution-50 text-caution-700', dot: 'bg-caution-500' },
  info: { pill: 'bg-brand-50 text-brand-700', dot: 'bg-brand-600' },
  neutral: { pill: 'bg-ink-50 text-ink-500', dot: 'bg-ink-300' },
  danger: { pill: 'bg-critical-50 text-critical-700', dot: 'bg-critical-600' },
  gold: { pill: 'bg-gold-100 text-gold-700', dot: 'bg-gold-500' },
}

const STATUS_TONE: Record<string, Tone> = {
  // Green: success and confirmed only.
  active: 'success', verified: 'success', matched: 'success', completed: 'success', paid: 'success', delivered: 'success', report_ready: 'success', published: 'success', resolved: 'success', sent: 'success', ended: 'success', approved: 'success', good: 'success', confirmed: 'success',
  // Amber: pending and attention.
  pending: 'pending', submitted: 'pending', in_review: 'pending', docs_requested: 'pending', waiting: 'pending', upcoming: 'pending', scheduled: 'pending', placed: 'pending', on_hold: 'pending', expiring: 'pending', open: 'pending', sample_collected: 'pending', invited: 'pending', missing: 'pending', fair: 'pending', paused: 'pending', not_run: 'pending',
  // Blue: moving through the system.
  in_progress: 'info', contained: 'info', live: 'info', processing: 'info', packed: 'info', out_for_delivery: 'info', ready: 'info',
  // Red: failures and destructive outcomes only.
  failed: 'danger', rejected: 'danger', suspended: 'danger', blocked: 'danger', mismatch: 'danger', dropped: 'danger', poor: 'danger',
  // Neutral: everything that simply stopped.
  inactive: 'neutral', cancelled: 'neutral', expired: 'neutral', closed: 'neutral', draft: 'neutral', archived: 'neutral', no_show: 'neutral', discontinued: 'neutral', on_leave: 'neutral', returned: 'neutral', disabled: 'neutral', refunded: 'neutral',
}

const LABELS: Record<string, string> = { no_show: 'No-show', docs_requested: 'Docs requested', not_run: 'Not checked', out_for_delivery: 'Out for delivery', report_ready: 'Report ready', ready: 'Ready for decision', ended: 'Completed', upcoming: 'Upcoming' }

export function statusLabel(status: string) {
  return LABELS[status] ?? humanize(status)
}

/** A status always carries a word as well as a colour. */
export function StatusBadge({ status, label, tone }: { status?: string; label?: string; tone?: Tone }) {
  const t = TONES[tone ?? (status ? STATUS_TONE[status] : undefined) ?? 'neutral']
  return (
    <span className={cn('inline-flex h-[22px] items-center gap-1.5 whitespace-nowrap rounded-chip px-2 text-caption font-medium', t.pill)}>
      <span className={cn('size-1.5 rounded-full', t.dot)} aria-hidden />
      {label ?? statusLabel(status ?? '')}
    </span>
  )
}

/** Soft colour pairs for initials; a person keeps the same one everywhere (from their name). */
const AVATAR_TONES = ['bg-blue-50 text-blue-700', 'bg-violet-50 text-violet-700', 'bg-cyan-50 text-cyan-700', 'bg-indigo-50 text-indigo-700', 'bg-fuchsia-50 text-fuchsia-700', 'bg-sky-50 text-sky-700', 'bg-teal-50 text-teal-700']

function avatarTone(name: string) {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return AVATAR_TONES[h % AVATAR_TONES.length]
}

export function Avatar({ name, size = 'md', gold }: { name: string; size?: 'sm' | 'md' | 'lg'; gold?: boolean }) {
  return (
    <span className={cn('grid shrink-0 place-items-center rounded-full font-semibold ring-2 ring-white', gold ? 'bg-gold-100 text-gold-700' : avatarTone(name), size === 'sm' ? 'size-7 text-micro' : size === 'lg' ? 'size-14 text-title-sm' : 'size-8 text-caption')}>
      {initials(name)}
    </span>
  )
}

export function PersonCell({ name, sub, gold }: { name: string; sub?: string; gold?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar name={name} gold={gold} />
      <div className="min-w-0">
        <div className="truncate font-medium text-ink-800">{name}</div>
        {sub ? <div className="tnum truncate text-caption text-ink-400">{sub}</div> : null}
      </div>
    </div>
  )
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-[28px] leading-9 font-extrabold tracking-tight text-ink-900">{title}</h1>
        {description ? <p className="mt-1 max-w-3xl text-body-sm text-ink-500">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}

export function Panel({ title, description, actions, className, children, flush }: { title?: React.ReactNode; description?: string; actions?: React.ReactNode; className?: string; children?: React.ReactNode; flush?: boolean }) {
  return (
    <section className={cn('rounded-[20px] bg-white shadow-tile', className)}>
      {title || actions ? (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-50 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {title ? <span className="h-5 w-1 shrink-0 rounded-full bg-linear-to-b from-brand-500 to-violet-500" aria-hidden /> : null}
            <div className="min-w-0">
              {title ? <h2 className="font-display text-[15px] leading-5 font-bold text-ink-900">{title}</h2> : null}
              {description ? <p className="text-caption text-ink-400">{description}</p> : null}
            </div>
          </div>
          {actions}
        </header>
      ) : null}
      <div className={flush ? '' : 'px-5 pt-4 pb-5'}>{children}</div>
    </section>
  )
}

export function StatTile({ label, value, hint, icon: Icon, gold, alert }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon?: React.ComponentType<{ className?: string }>; gold?: boolean; alert?: boolean }) {
  // Colours are in globals.css: each tile in a row takes the next accent (.stat-tile, .stat-gold).
  return (
    <div className={cn('stat-tile group relative overflow-hidden rounded-[18px] bg-white p-4 shadow-tile transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card', gold && 'stat-gold bg-gold-50/60 ring-1 ring-gold-200')}>
      <span className="stat-bar absolute inset-x-0 top-0 h-[3px]" aria-hidden />
      <span className="stat-glow pointer-events-none absolute -top-10 -right-10 size-32 opacity-[0.16] transition-opacity group-hover:opacity-25" aria-hidden />
      <div className="relative flex items-start justify-between gap-3">
        <span className="min-w-0 pt-0.5 text-caption font-semibold text-ink-500">{label}</span>
        {Icon ? (
          <span className="stat-icon grid size-10 shrink-0 place-items-center rounded-[12px] text-white">
            <Icon className="size-[18px]" />
          </span>
        ) : null}
      </div>
      <div className={cn('tnum relative -mt-1 font-display text-[28px] leading-9 font-extrabold tracking-tight', alert ? 'text-critical-700' : 'text-ink-900')}>{value}</div>
      {hint ? <div className="tnum relative mt-1 truncate text-caption text-ink-400">{hint}</div> : null}
    </div>
  )
}

export function StatRow({ children, loading, count = 4 }: { children?: React.ReactNode; loading?: boolean; count?: number }) {
  const cols = count === 6 ? 'sm:grid-cols-3 xl:grid-cols-6' : count >= 5 ? 'sm:grid-cols-3 xl:grid-cols-5' : count === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2 xl:grid-cols-4'
  return (
    <div className={cn('mb-4 grid grid-cols-2 gap-3', cols)}>
      {loading ? Array.from({ length: count }, (_, i) => <div key={i} className="h-[112px] animate-pulse rounded-[18px] bg-white shadow-tile" />) : children}
    </div>
  )
}

export function KV({ items, className }: { items: [string, React.ReactNode][]; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2', className)}>
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-caption text-ink-400">{k}</dt>
          <dd className="tnum break-words text-body-sm text-ink-800">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

/** A detail-page section: a soft card with a coloured icon badge (tint is a Tailwind gradient, e.g. "from-blue-500 to-blue-600"). */
export function InfoCard({ icon: Icon, title, tint = 'from-brand-500 to-brand-600', actions, className, children }: { icon: React.ComponentType<{ className?: string }>; title: React.ReactNode; tint?: string; actions?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn('min-w-0 rounded-[16px] bg-ink-50/40 p-4 ring-1 ring-ink-100/80', className)}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2.5 text-body-sm font-bold text-ink-900">
          <span className={cn('grid size-7 shrink-0 place-items-center rounded-[9px] bg-linear-to-br text-white', tint)}><Icon className="size-3.5" /></span>
          {title}
        </h3>
        {actions}
      </div>
      {children}
    </section>
  )
}

export function SectionTitle({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h3 className={cn('mb-2 mt-5 text-micro font-semibold tracking-wide text-ink-400 uppercase first:mt-0', className)}>{children}</h3>
}

export function EmptyState({ title = 'Nothing here yet', body, action }: { title?: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-3 grid size-14 place-items-center rounded-full bg-linear-to-br from-brand-50 to-violet-100 text-brand-500 ring-8 ring-brand-50/50">
        <Inbox className="size-6" />
      </div>
      <p className="font-semibold text-ink-800">{title}</p>
      {body ? <p className="mt-0.5 max-w-sm text-body-sm text-ink-400">{body}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center" role="alert">
      <div className="mb-3 grid size-11 place-items-center rounded-tile bg-critical-50 text-critical-600">
        <AlertTriangle className="size-5" />
      </div>
      <p className="font-medium text-ink-700">Couldn’t load this</p>
      <p className="mt-0.5 max-w-sm text-body-sm text-ink-400">{message}</p>
      <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>
        <RotateCw />
        Try again
      </Button>
    </div>
  )
}
