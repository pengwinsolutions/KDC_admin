'use client'
/**
 * The Partner portal's Notifications page: new orders, order changes and stock
 * alerts for this person. Filter by category and read state, grouped Today /
 * Yesterday / This week / Earlier; opening one marks it read and goes to the
 * order (or stock); mark read/unread, delete, mark all read; the email
 * switches and the new-order sound. Updates itself when the bell's poll sees
 * something new.
 */
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCheck, Loader2, MoreHorizontal, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState, PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { useSessionStore } from '@/store/session.store'
import { CATEGORIES, getEmailPreferences, listInbox, readAll, removeNotification, saveEmailPreferences, setRead, type EmailPreferences, type InboxQuery, type PortalNotification } from './api'
import { patchLatest, refreshInbox, unreadOf, useInboxStore } from './inbox-store'
import { MuteToggle } from './NotificationsBell'
import { EmptyInbox, NotificationItem } from './NotificationItem'
import { openNotification, useInboxKey } from './useInboxPoller'

const GROUPS = ['Today', 'Yesterday', 'This week', 'Earlier'] as const
const READ_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'read', label: 'Read' },
] as const
const PAGE = 25

type ReadFilter = (typeof READ_FILTERS)[number]['value']
interface ListState {
  rows: PortalNotification[]
  total: number
  page: number
}

export function PharmacyNotificationsScreen() {
  const router = useRouter()
  const key = useInboxKey()
  const summary = useInboxStore((s) => s.summary)
  const [category, setCategory] = useState('')
  const [filter, setFilter] = useState<ReadFilter>('all')
  const [list, setList] = useState<ListState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [marking, setMarking] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const query = useRef<InboxQuery>({})

  const load = useCallback(async (q: InboxQuery, page: number) => {
    const r = await listInbox({ ...q, page, limit: PAGE })
    return { rows: r?.rows ?? [], total: r?.total ?? 0, page }
  }, [])

  // First page whenever the filters change.
  useEffect(() => {
    const q: InboxQuery = { category: category || undefined, filter }
    query.current = q
    let alive = true
    load(q, 1).then(
      (r) => alive && (setList(r), setError(null)),
      (e: Error) => alive && setError(e.message),
    )
    return () => {
      alive = false
    }
  }, [category, filter, attempt, load])

  // Something new arrived (the bell's poll): bring the first page up to date, keeping what's loaded below it.
  const total = summary?.total
  const lastTotal = useRef<number | undefined>(undefined)
  useEffect(() => {
    const before = lastTotal.current
    lastTotal.current = total
    if (before === undefined || total === undefined || total <= before) return
    const q = query.current
    load(q, 1).then(
      (r) => {
        if (query.current !== q) return
        setList((cur) => {
          if (!cur) return r
          const ids = new Set(r.rows.map((n) => n.id))
          return { ...cur, total: r.total, rows: [...r.rows, ...cur.rows.filter((n) => !ids.has(n.id))] }
        })
      },
      () => undefined,
    )
  }, [total, load])

  const loadMore = async () => {
    if (!list) return
    setLoadingMore(true)
    try {
      const q = query.current
      const r = await load(q, list.page + 1)
      if (query.current !== q) return
      setList((cur) => (cur ? { rows: [...cur.rows, ...r.rows.filter((n) => !cur.rows.some((c) => c.id === n.id))], total: r.total, page: r.page } : r))
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setLoadingMore(false)
    }
  }

  const sync = () => key && void refreshInbox(key)
  const patchRow = (id: number, change: Partial<PortalNotification> | null) =>
    setList((cur) => (cur ? { ...cur, total: change ? cur.total : cur.total - 1, rows: cur.rows.flatMap((n) => (n.id !== id ? [n] : change ? [{ ...n, ...change }] : [])) } : cur))

  const open = (n: PortalNotification) => {
    if (n.unread) patchRow(n.id, { unread: false })
    openNotification(n, (h) => router.push(h), key)
  }
  const toggleRead = async (n: PortalNotification) => {
    patchRow(n.id, { unread: !n.unread })
    patchLatest((rows) => rows.map((r) => (r.id === n.id ? { ...r, unread: !n.unread } : r)), n.unread ? -1 : 1, n.category)
    try {
      await setRead(n.id, n.unread)
    } catch (e) {
      patchRow(n.id, { unread: n.unread })
      toast.error(errorText(e))
    } finally {
      sync()
    }
  }
  const remove = async (n: PortalNotification) => {
    patchRow(n.id, null)
    patchLatest((rows) => rows.filter((r) => r.id !== n.id), n.unread ? -1 : 0, n.category)
    try {
      await removeNotification(n.id)
    } catch (e) {
      toast.error(errorText(e))
      setList((cur) => (cur ? { ...cur, total: cur.total + 1, rows: [...cur.rows, n].sort((a, b) => b.id - a.id) } : cur))
    } finally {
      sync()
    }
  }
  const markAll = async () => {
    setMarking(true)
    try {
      const r = await readAll(category || undefined)
      setList((cur) => (cur ? { ...cur, rows: filter === 'unread' ? [] : cur.rows.map((n) => ({ ...n, unread: false })), total: filter === 'unread' ? 0 : cur.total } : cur))
      toast.success(r.updated ? `Marked ${r.updated} as read` : 'Nothing unread here')
      sync()
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setMarking(false)
    }
  }

  const unreadHere = category ? unreadOf(summary, category) : (summary?.unread ?? 0)
  const chips = [{ value: '', label: 'All', unread: summary?.unread ?? 0 }, ...CATEGORIES.map((c) => ({ value: c, label: c, unread: unreadOf(summary, c) }))]

  return (
    <>
      <PageHeader
        title="Notifications"
        description={summary?.unread ? `${summary.unread} unread` : 'New orders, cancellations and stock alerts for your store.'}
        actions={
          <>
            <MuteToggle withLabel className="ring-1 ring-ink-100 ring-inset" />
            <Button variant="secondary" onClick={() => void markAll()} disabled={!unreadHere || marking}>
              {marking ? <Loader2 className="animate-spin" /> : <CheckCheck />}
              {category ? `Mark ${category.toLowerCase()} read` : 'Mark all read'}
            </Button>
          </>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Category">
              {chips.map((c) => (
                <button
                  key={c.value || 'all'}
                  type="button"
                  aria-pressed={category === c.value}
                  onClick={() => setCategory(c.value)}
                  className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-caption font-semibold transition-colors', category === c.value ? 'bg-ink-900 text-white' : 'bg-white text-ink-600 shadow-tile hover:bg-ink-50')}
                >
                  {c.label}
                  {c.unread ? <span className={cn('tnum rounded-full px-1.5 text-micro', category === c.value ? 'bg-white/20' : 'bg-brand-50 text-brand-700')}>{c.unread}</span> : null}
                </button>
              ))}
            </div>
            <div className="flex shrink-0 rounded-chip bg-white p-0.5 shadow-tile" role="group" aria-label="Read state">
              {READ_FILTERS.map((f) => (
                <button key={f.value} type="button" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)} className={cn('rounded-[8px] px-2.5 py-1 text-caption font-medium', filter === f.value ? 'bg-brand-50 text-brand-700' : 'text-ink-500 hover:text-ink-800')}>
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {error && !list ? (
            <Panel>
              <ErrorState message={error} onRetry={() => setAttempt((a) => a + 1)} />
            </Panel>
          ) : !list ? (
            <div className="space-y-2.5" aria-busy>
              {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full rounded-tile" />)}
            </div>
          ) : list.rows.length === 0 ? (
            <Panel>
              <EmptyInbox title={filter === 'unread' ? 'Nothing unread' : category ? `No ${category.toLowerCase()} notifications` : undefined} body={filter === 'unread' ? 'You’re all caught up.' : undefined} />
            </Panel>
          ) : (
            <div className="space-y-5">
              {GROUPS.map((g) => {
                const rows = list.rows.filter((n) => ((GROUPS as readonly string[]).includes(n.group) ? n.group : 'Earlier') === g)
                if (!rows.length) return null
                return (
                  <section key={g} aria-label={g}>
                    <h2 className="mb-2 text-micro font-semibold tracking-wide text-ink-400 uppercase">{g}</h2>
                    <ul className="space-y-2">
                      {rows.map((n) => (
                        <li key={n.id}>
                          <NotificationItem
                            n={n}
                            onOpen={open}
                            trailing={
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
                            }
                          />
                        </li>
                      ))}
                    </ul>
                  </section>
                )
              })}
              {list.rows.length < list.total ? (
                <div className="flex justify-center">
                  <Button variant="secondary" onClick={() => void loadMore()} disabled={loadingMore}>
                    {loadingMore ? <Loader2 className="animate-spin" /> : null}
                    Show older ({list.total - list.rows.length} more)
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </div>
        <EmailAlerts />
      </div>
    </>
  )
}

const EMAILS: { key: keyof EmailPreferences; label: string; hint: string; ownerOnly?: boolean }[] = [
  { key: 'newOrders', label: 'New orders', hint: 'When KDC+ assigns an order to your store.' },
  { key: 'orderChanges', label: 'Cancelled or moved orders', hint: 'When an order you have is cancelled or moved to another pharmacy.' },
  { key: 'stockAlerts', label: 'Daily stock alert', hint: 'Low, out-of-stock and expiring batches. Sent to the owner.', ownerOnly: true },
]

/** Which notices also come by email (this page always has them). */
function EmailAlerts() {
  const owner = useSessionStore((s) => s.session?.pharmacyRole === 'owner')
  const [prefs, setPrefs] = useState<Partial<EmailPreferences> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState<keyof EmailPreferences | null>(null)

  useEffect(() => {
    let alive = true
    getEmailPreferences().then(
      (p) => alive && setPrefs(p),
      (e: Error) => alive && setError(e.message),
    )
    return () => {
      alive = false
    }
  }, [])

  const change = async (k: keyof EmailPreferences, on: boolean) => {
    const before = prefs
    setPrefs({ ...prefs, [k]: on })
    setSaving(k)
    try {
      setPrefs(await saveEmailPreferences({ [k]: on }))
      toast.success(on ? 'Emails turned on' : 'Emails turned off')
    } catch (e) {
      setPrefs(before)
      toast.error(errorText(e))
    } finally {
      setSaving(null)
    }
  }

  return (
    <Panel title="Email alerts" description="Notices always appear here; choose which also come by email." className="self-start">
      {error ? (
        <p className="text-body-sm text-ink-500" role="alert">{error}</p>
      ) : !prefs ? (
        <div className="space-y-3" aria-busy>
          {[0, 1].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
        </div>
      ) : (
        <ul className="space-y-3.5">
          {EMAILS.filter((e) => !e.ownerOnly || owner).map((e) => (
            <li key={e.key} className="flex items-start gap-3">
              <label htmlFor={`email-${e.key}`} className="min-w-0 flex-1 cursor-pointer">
                <span className="block text-body-sm font-medium text-ink-800">{e.label}</span>
                <span className="block text-caption text-ink-400">{e.hint}</span>
              </label>
              <Switch id={`email-${e.key}`} checked={prefs[e.key] !== false} disabled={saving === e.key} onCheckedChange={(v) => void change(e.key, v)} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
