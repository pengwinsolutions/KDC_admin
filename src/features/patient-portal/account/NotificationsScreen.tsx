'use client'
/**
 * Notifications (the app's inbox): filter by category, grouped Today / Yesterday / This week /
 * Earlier. Opening one marks it read and goes to what it's about; mark read/unread, delete,
 * mark all read.
 */
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { Bell, CalendarClock, CheckCheck, CreditCard, FileText, FlaskConical, Info, Loader2, MoreHorizontal, Pill, Tag, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { date, time } from '@/lib/format'
import { cn } from '@/lib/utils'
import {
  NOTIFICATION_ACTIONS,
  NOTIFICATION_CATEGORIES,
  deleteNotification,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationRow,
} from '@/services/portal/patient-account'
import { CardSkeleton, EmptyState, PageHeader } from '../ui/premium'
import { portalHref } from '../common'

const GROUPS = ['Today', 'Yesterday', 'This week', 'Earlier']
/** Where a notification opens: its booking, order… in the portal; or a campaign's own link (a portal page, or a web page in a new tab). */
function targetOf(n: NotificationRow): { href: string; external: boolean } | null {
  const href = portalHref(n.data?.type, n.data?.code)
  if (href) return { href, external: false }
  const link = (n.data?.link ?? n.data?.url ?? '').trim()
  if (link.startsWith('/my/') && !link.startsWith('//')) return { href: link, external: false }
  if (/^https:\/\//i.test(link)) return { href: link, external: true }
  return null
}
const categoryOf = (n: NotificationRow) => ((NOTIFICATION_CATEGORIES as readonly string[]).includes(n.category) ? n.category : 'System')
const ICON: Record<string, { icon: React.ComponentType<{ className?: string }>; tint: string }> = {
  Appointments: { icon: CalendarClock, tint: 'bg-brand-50 text-brand-600' },
  Prescriptions: { icon: FileText, tint: 'bg-vital-50 text-vital-600' },
  Diagnostics: { icon: FlaskConical, tint: 'bg-ink-50 text-ink-600' },
  Pharmacy: { icon: Pill, tint: 'bg-caution-50 text-caution-600' },
  Payments: { icon: CreditCard, tint: 'bg-brand-50 text-brand-700' },
  Offers: { icon: Tag, tint: 'bg-gold-50 text-gold-700' },
  System: { icon: Info, tint: 'bg-ink-50 text-ink-500' },
}

export function NotificationsScreen() {
  const router = useRouter()
  const list = useResource(listNotifications)
  const [rows, setRows] = useState<NotificationRow[] | null>(null)
  const items = rows ?? list.data
  const [filter, setFilter] = useState<string>('All')
  const [marking, setMarking] = useState(false)
  const visible = useMemo(() => (items ?? []).filter((n) => filter === 'All' || categoryOf(n) === filter), [items, filter])
  const unread = (items ?? []).filter((n) => n.unread).length

  const patch = (id: number, change: Partial<NotificationRow> | null) => setRows((items ?? []).flatMap((n) => (n.id !== id ? [n] : change ? [{ ...n, ...change }] : [])))

  const open = (n: NotificationRow) => {
    if (n.unread) {
      patch(n.id, { unread: false })
      void markNotificationRead(n.id).catch(() => undefined)
    }
    const to = targetOf(n)
    if (!to) return
    if (to.external) window.open(to.href, '_blank', 'noopener,noreferrer')
    else router.push(to.href)
  }
  const toggleRead = async (n: NotificationRow) => {
    patch(n.id, { unread: !n.unread })
    try {
      await markNotificationRead(n.id, n.unread)
    } catch (e) {
      patch(n.id, { unread: n.unread })
      toast.error(errorText(e))
    }
  }
  const remove = async (n: NotificationRow) => {
    const before = items
    patch(n.id, null)
    try {
      await deleteNotification(n.id)
    } catch (e) {
      setRows(before)
      toast.error(errorText(e))
    }
  }
  const readAll = async () => {
    setMarking(true)
    try {
      await markAllNotificationsRead()
      setRows((items ?? []).map((n) => ({ ...n, unread: false })))
      toast.success('All caught up')
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setMarking(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle={unread ? `${unread} unread` : 'Updates on your appointments, orders, tests and payments.'}
        actions={
          <Button variant="secondary" onClick={() => void readAll()} disabled={!unread || marking}>
            {marking ? <Loader2 className="animate-spin" /> : <CheckCheck />}
            {unread ? 'Mark all read' : 'All read'}
          </Button>
        }
      />
      <div className="mb-5 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter notifications">
        {['All', ...NOTIFICATION_CATEGORIES].map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn('shrink-0 rounded-full px-3.5 py-1.5 text-body-sm font-semibold transition-colors', filter === f ? 'bg-ink-900 text-white' : 'bg-white text-ink-600 shadow-tile hover:bg-ink-50')}>
            {f}
          </button>
        ))}
      </div>
      {list.error && !items ? (
        <EmptyState icon={<Bell />} title="Couldn’t load your notifications" body={list.error} action={<Button onClick={list.reload}>Try again</Button>} />
      ) : !items ? (
        <div className="space-y-3">{[0, 1, 2, 3].map((i) => <CardSkeleton key={i} rows={1} />)}</div>
      ) : visible.length === 0 ? (
        <EmptyState icon={<Bell />} title="Nothing here yet" body="We’ll let you know about appointments, reports, orders and payments here." />
      ) : (
        <div className="space-y-6">
          {GROUPS.map((g) => {
            const group = visible.filter((n) => (GROUPS.includes(n.group) ? n.group : 'Earlier') === g)
            if (!group.length) return null
            return (
              <section key={g} aria-label={g}>
                <p className="mb-2.5 text-caption font-bold tracking-[.08em] text-ink-400 uppercase">{g}</p>
                <ul className="space-y-2.5">
                  {group.map((n) => {
                    const meta = ICON[categoryOf(n)]
                    const to = targetOf(n)
                    const action = !to ? undefined : n.data?.type && NOTIFICATION_ACTIONS[n.data.type] ? NOTIFICATION_ACTIONS[n.data.type] : n.data?.type === 'campaign' ? 'Take a look' : 'Open'
                    return (
                      <li key={n.id} className={cn('group relative flex gap-3 rounded-tile p-4 shadow-tile transition-all hover:shadow-card', n.unread ? 'bg-white ring-1 ring-brand-100' : 'bg-white/70')}>
                        <span className={cn('grid size-10 shrink-0 place-items-center rounded-tile', meta.tint)}>
                          <meta.icon className="size-[18px]" />
                        </span>
                        <button type="button" onClick={() => open(n)} className="min-w-0 flex-1 text-left after:absolute after:inset-0 after:rounded-tile focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-brand-600">
                          {n.unread ? <span className="sr-only">Unread: </span> : null}
                          <span className="flex items-start gap-2">
                            <span className={cn('flex-1 text-body-sm', n.unread ? 'font-bold text-ink-900' : 'font-semibold text-ink-700')}>{n.title}</span>
                            <span className="tnum shrink-0 text-caption text-ink-400">{n.group === 'Today' ? time(n.createdAt) : date(n.createdAt)}</span>
                          </span>
                          <span className="mt-0.5 block text-body-sm text-ink-500">{n.body}</span>
                          {action ? <span className="mt-2 inline-block text-caption font-semibold text-brand-700">{action} →</span> : null}
                        </button>
                        {n.unread ? <span className="absolute top-4 left-2 size-2 rounded-full bg-brand-600" aria-hidden /> : null}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" className="relative z-10 -mr-1 shrink-0" aria-label={`More for “${n.title}”`}>
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent>
                            <DropdownMenuItem onSelect={() => void toggleRead(n)}>
                              <CheckCheck />
                              {n.unread ? 'Mark as read' : 'Mark as unread'}
                            </DropdownMenuItem>
                            <DropdownMenuItem destructive onSelect={() => void remove(n)}>
                              <Trash2 />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })}
        </div>
      )}
    </>
  )
}
