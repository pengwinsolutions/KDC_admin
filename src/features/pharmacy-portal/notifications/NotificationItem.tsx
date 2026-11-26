'use client'
/** One notice, as the header dropdown and the Notifications page show it. */
import { Ban, Bell, ClipboardList, Info, PackageSearch, Repeat2 } from 'lucide-react'
import { date, time } from '@/lib/format'
import { cn } from '@/lib/utils'
import { actionLabel, type PortalNotification } from './api'

const ICON: Record<string, { icon: React.ComponentType<{ className?: string }>; tint: string }> = {
  'pharmacy.order_assigned': { icon: ClipboardList, tint: 'bg-brand-50 text-brand-600' },
  'pharmacy.order_cancelled': { icon: Ban, tint: 'bg-critical-50 text-critical-600' },
  'pharmacy.order_reassigned': { icon: Repeat2, tint: 'bg-caution-50 text-caution-600' },
  'pharmacy.inventory_alert': { icon: PackageSearch, tint: 'bg-caution-50 text-caution-600' },
}
const FALLBACK = { icon: Info, tint: 'bg-ink-50 text-ink-500' }

export const iconOf = (n: Pick<PortalNotification, 'event'>) => ICON[n.event] ?? FALLBACK

/** "10:42 AM" today, "24 Nov 2026" before. */
export const whenOf = (n: Pick<PortalNotification, 'group' | 'createdAt'>) => (n.group === 'Today' ? time(n.createdAt) : date(n.createdAt))

export function NotificationItem({ n, onOpen, compact, trailing }: { n: PortalNotification; onOpen: (n: PortalNotification) => void; compact?: boolean; trailing?: React.ReactNode }) {
  const meta = iconOf(n)
  const action = actionLabel(n)
  return (
    <div className={cn('group relative flex gap-3 transition-colors', compact ? 'rounded-lg px-2.5 py-2 hover:bg-ink-50' : 'rounded-tile p-4 shadow-tile hover:shadow-card', !compact && (n.unread ? 'bg-white ring-1 ring-brand-100' : 'bg-white/70'))}>
      <span className={cn('grid shrink-0 place-items-center rounded-tile', compact ? 'size-8' : 'size-10', meta.tint)}>
        <meta.icon className={compact ? 'size-4' : 'size-[18px]'} />
      </span>
      <button type="button" onClick={() => onOpen(n)} className="min-w-0 flex-1 text-left after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-brand-600">
        <span className="flex items-start gap-2">
          <span className={cn('min-w-0 flex-1 text-body-sm', compact && 'truncate', n.unread ? 'font-semibold text-ink-900' : 'font-medium text-ink-600')}>{n.title}</span>
          <span className="tnum shrink-0 text-micro text-ink-400">{whenOf(n)}</span>
        </span>
        <span className={cn('mt-0.5 block text-caption text-ink-500', compact && 'line-clamp-2')}>{n.body}</span>
        {!compact && action ? <span className="mt-2 inline-block text-caption font-semibold text-brand-700">{action} →</span> : null}
      </button>
      {n.unread ? <span className={cn('absolute size-2 rounded-full bg-brand-600', compact ? 'top-2 left-1' : 'top-4 left-2')} aria-label="Unread" /> : null}
      {trailing}
    </div>
  )
}

export function EmptyInbox({ title = 'No notifications yet', body = 'New orders, cancellations and stock alerts for your store show up here.' }: { title?: string; body?: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <div className="mb-3 grid size-11 place-items-center rounded-tile bg-ink-50 text-ink-300">
        <Bell className="size-5" />
      </div>
      <p className="font-medium text-ink-700">{title}</p>
      <p className="mt-0.5 max-w-sm text-body-sm text-ink-400">{body}</p>
    </div>
  )
}
