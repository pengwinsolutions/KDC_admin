'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { AlertTriangle, CheckCheck, ChevronLeft, ChevronRight, ExternalLink, Mail, MailOpen, MoreHorizontal, Search, Trash2, X } from 'lucide-react'
import { EmptyState, ErrorState, PageHeader } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { count } from '@/lib/format'
import { act, fire } from '@/lib/task'
import { cn } from '@/lib/utils'
import { bulkNotifications, deleteNotification, getInboxSummary, listNotifications, markAllRead, setRead } from '@/services/notifications.service'
import { useAppStore } from '@/store/app.store'
import { confirmAction } from '@/store/overlay.store'
import type { AdminNotification } from '@/types'
import { CountTabs, useUrlSync } from '../kdc-store/ui'
import { relative } from '../patients/shared'
import { dayGroup, whenIst } from './shared'

const PAGE = 25
type Kind = '' | 'action' | 'info'

/**
 * Notifications → Inbox: the work waiting for you. Searched and filtered on the server;
 * urgent items stand out; grouped Today / Yesterday / Earlier; bulk read, unread and delete;
 * "Mark all read" applies to what the current filter shows. Everything lives in the URL.
 */
export function NotificationsScreen() {
  const router = useRouter()
  const sp = useSearchParams()
  const sync = useUrlSync()
  const [signal, reload] = useReloader()
  const [q, setQ] = useState(sp.get('q') ?? '')
  const [term, setTerm] = useState(q)
  const [kind, setKind] = useState<Kind>((['action', 'info'].includes(sp.get('kind') ?? '') ? sp.get('kind') : '') as Kind)
  const [category, setCategory] = useState(sp.get('category') ?? '')
  const [read, setReadFilter] = useState(['unread', 'read'].includes(sp.get('read') ?? '') ? sp.get('read')! : '')
  const [page, setPage] = useState(Math.max(1, Number(sp.get('page')) || 1))
  const [selected, setSelected] = useState<Set<string>>(new Set())

  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 300)
    return () => clearTimeout(t)
  }, [q])
  useEffect(() => {
    sync({ q: term, kind, category, read, page })
  }, [sync, term, kind, category, read, page])

  const params = useMemo(() => ({ q: term || undefined, page, pageSize: PAGE, filters: { kind, category, read } }), [term, page, kind, category, read])
  const fetchList = useCallback(() => listNotifications(params), [params])
  const list = useResource(fetchList, `${JSON.stringify(params)}#${signal}`)
  const summary = useResource(getInboxSummary, String(signal))
  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE))
  const s = summary.data

  // Also refreshes the header bell's unread badge (it reloads on navigation or a data bump).
  const refresh = () => {
    reload()
    useAppStore.getState().bumpData()
  }
  const changed = () => {
    setSelected(new Set())
    refresh()
  }
  const reset = (fn: () => void) => {
    fn()
    setPage(1)
    setSelected(new Set())
  }

  const open = (n: AdminNotification) => {
    if (n.unread) setRead(n.id, false).then(refresh, () => undefined)
    if (n.href) router.push(n.href)
  }

  const scopeLabel = [kind === 'action' ? 'needing action' : kind === 'info' ? 'FYI' : '', category ? `in ${category}` : '', term ? `matching “${term}”` : ''].filter(Boolean).join(' ')
  const unreadInScope = kind === '' && !category && !term ? (s?.unread ?? 0) : kind && !category && !term ? (s?.[kind].unread ?? 0) : !kind && category && !term ? (s?.categories.find((c) => c.category === category)?.unread ?? 0) : null
  const markAll = () =>
    confirmAction({
      title: scopeLabel ? `Mark everything ${scopeLabel} as read?` : 'Mark every notification as read?',
      description: unreadInScope === null ? 'Only notifications that match the current filters change.' : `${count(unreadInScope)} unread notification${unreadInScope === 1 ? '' : 's'} will be marked as read.`,
      confirmLabel: 'Mark as read',
      onConfirm: async () => {
        await act(() => markAllRead({ category: category || undefined, kind: kind || undefined, q: term || undefined }), (r) => `${count(r.updated)} marked as read`)
        changed()
      },
    })

  const runBulk = async (action: 'read' | 'unread' | 'delete') => {
    const ids = [...selected]
    await act(() => bulkNotifications(ids, action), (r) => `${count(r.done.length)} ${action === 'delete' ? 'deleted' : `marked as ${action}`}${r.failed.length ? `, ${count(r.failed.length)} not found` : ''}`).catch(() => undefined)
    changed()
  }

  const toggle = (id: string) =>
    setSelected((x) => {
      const n = new Set(x)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id))

  const groups = (['Today', 'Yesterday', 'Earlier'] as const).map((g) => ({ g, items: rows.filter((r) => dayGroup(r.at) === g) })).filter((x) => x.items.length)
  const kindTabs = [
    { key: '' as Kind, label: 'All', count: s ? s.unread : null },
    { key: 'action' as Kind, label: 'Needs action', count: s ? s.action.unread : null, tone: 'warn' as const },
    { key: 'info' as Kind, label: 'FYI', count: s ? s.info.unread : null },
  ]

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Work waiting for you across KDC+. Opening a notification takes you to the record."
        actions={
          <Button variant="secondary" onClick={markAll} disabled={!s?.unread}>
            <CheckCheck />
            {scopeLabel ? 'Mark these as read' : 'Mark all as read'}
          </Button>
        }
      />

      {s?.urgentUnread ? (
        <p className="mb-3 flex items-center gap-2 rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-800" role="status">
          <AlertTriangle className="size-4 shrink-0 text-critical-600" aria-hidden />
          {count(s.urgentUnread)} urgent unread: someone is waiting on these.
          <button type="button" className="ml-auto shrink-0 font-medium underline" onClick={() => reset(() => (setKind('action'), setReadFilter('unread'), setCategory('')))}>
            Show
          </button>
        </p>
      ) : null}

      <CountTabs tabs={kindTabs} value={kind} onChange={(k) => reset(() => setKind(k))} label="Kind" />

      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Categories">
        {[{ category: '', total: s?.total ?? 0, unread: s?.unread ?? 0 }, ...(s?.categories ?? [])].map((c) => {
          const active = c.category === category
          return (
            <button key={c.category || 'all'} type="button" aria-pressed={active} onClick={() => reset(() => setCategory(c.category))} className={cn('inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-caption font-medium ring-1 ring-inset transition-colors', active ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink-600 ring-ink-100 hover:bg-ink-50')}>
              {c.category || 'All categories'}
              {c.unread ? <span className={cn('tnum rounded-full px-1.5 text-micro leading-4 font-semibold', active ? 'bg-white/20 text-white' : 'bg-brand-50 text-brand-700')} title={`${c.unread} unread of ${c.total}`}>{count(c.unread)}</span> : null}
            </button>
          )
        })}
      </div>

      <section className="rounded-card bg-white shadow-tile">
        <div className="flex flex-wrap items-center gap-2 p-3">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-300" />
            <Input value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} placeholder="Search title, text or code" aria-label="Search notifications" className="pl-9" />
          </div>
          <Select value={read} onValueChange={(v) => reset(() => setReadFilter(v))} options={[{ value: '', label: 'Read and unread' }, { value: 'unread', label: 'Unread' }, { value: 'read', label: 'Read' }]} ariaLabel="Read state" className="w-auto min-w-[150px]" />
          {term || category || read || kind ? (
            <Button variant="ghost" size="sm" onClick={() => reset(() => (setQ(''), setTerm(''), setCategory(''), setReadFilter(''), setKind('')))}>
              <X />
              Clear all
            </Button>
          ) : null}
          <span className="tnum ml-auto text-caption text-ink-400">{list.data ? `${count(total)} notification${total === 1 ? '' : 's'}` : ''}</span>
        </div>

        {selected.size ? (
          <div className="flex flex-wrap items-center gap-2 border-y border-brand-100 bg-brand-50 px-4 py-2">
            <span className="tnum text-body-sm font-medium text-brand-800">{count(selected.size)} selected</span>
            <Button size="sm" variant="secondary" onClick={() => void runBulk('read')}>
              <MailOpen />
              Mark read
            </Button>
            <Button size="sm" variant="secondary" onClick={() => void runBulk('unread')}>
              <Mail />
              Mark unread
            </Button>
            <Button size="sm" variant="destructive-soft" onClick={() => confirmAction({ title: `Delete ${count(selected.size)} notification${selected.size === 1 ? '' : 's'}?`, description: 'They are removed from your inbox only.', confirmLabel: 'Delete', destructive: true, onConfirm: () => runBulk('delete') })}>
              <Trash2 />
              Delete
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear selection
            </Button>
          </div>
        ) : null}

        <div aria-busy={list.loading} className={cn(list.loading && list.data && 'opacity-60')}>
          {list.error ? (
            <ErrorState message={list.error} onRetry={list.reload} />
          ) : !list.data ? (
            <div className="space-y-2 px-4 pb-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
          ) : rows.length === 0 ? (
            <EmptyState title={term || category || read || kind ? 'Nothing matches these filters' : 'You’re all caught up'} body={term || category || read || kind ? 'Try another search or clear the filters.' : 'New alerts about work waiting for you will appear here.'} />
          ) : (
            <>
              <div className="flex items-center gap-2 border-t border-ink-50 px-4 py-1.5">
                <Checkbox aria-label="Select all on this page" checked={allOnPage ? true : selected.size ? 'indeterminate' : false} onCheckedChange={() => setSelected(allOnPage ? new Set() : new Set(rows.map((r) => r.id)))} />
                <span className="text-caption text-ink-400">Select page</span>
              </div>
              {groups.map(({ g, items }) => (
                <div key={g}>
                  <h2 className="border-y border-ink-50 bg-ink-50/60 px-4 py-1 text-micro font-semibold tracking-wide text-ink-500 uppercase">{g}</h2>
                  <ul>
                    {items.map((n) => (
                      <InboxRow key={n.id} n={n} selected={selected.has(n.id)} onToggle={() => toggle(n.id)} onOpen={() => open(n)} onChanged={changed} />
                    ))}
                  </ul>
                </div>
              ))}
            </>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-50 px-4 py-2.5">
          <span className="tnum text-caption text-ink-400">{total ? `${count((page - 1) * PAGE + 1)}–${count(Math.min(page * PAGE, total))} of ${count(total)}` : '0 results'}</span>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon-sm" aria-label="Previous page" disabled={page <= 1} onClick={() => (setPage(page - 1), setSelected(new Set()))}>
              <ChevronLeft />
            </Button>
            <span className="tnum px-2 text-caption text-ink-600">Page {count(page)} of {count(pages)}</span>
            <Button variant="ghost" size="icon-sm" aria-label="Next page" disabled={page >= pages} onClick={() => (setPage(page + 1), setSelected(new Set()))}>
              <ChevronRight />
            </Button>
          </div>
        </footer>
      </section>
    </>
  )
}

function InboxRow({ n, selected, onToggle, onOpen, onChanged }: { n: AdminNotification; selected: boolean; onToggle: () => void; onOpen: () => void; onChanged: () => void }) {
  const urgent = n.priority === 'urgent'
  const high = n.priority === 'high'
  return (
    <li className={cn('group flex items-start gap-3 border-b border-ink-50 px-4 py-2.5 last:border-b-0', selected ? 'bg-brand-50/50' : 'hover:bg-ink-50/50', urgent && n.unread && 'border-l-[3px] border-l-critical-500 bg-critical-50/40 pl-[13px]')}>
      <span className="pt-0.5" onClick={(e) => e.stopPropagation()}>
        <Checkbox aria-label={`Select “${n.title}”`} checked={selected} onCheckedChange={onToggle} />
      </span>
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-start gap-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
        <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.unread ? 'bg-brand-600' : 'bg-transparent')} aria-label={n.unread ? 'Unread' : undefined} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            {urgent ? <span className="rounded-chip bg-critical-600 px-1.5 text-micro leading-[18px] font-semibold text-white uppercase">Urgent</span> : high ? <span className="rounded-chip bg-caution-50 px-1.5 text-micro leading-[18px] font-semibold text-caution-700 uppercase">High</span> : null}
            <span className={cn('min-w-0 break-words', n.unread ? 'font-semibold text-ink-900' : 'text-ink-700')}>{n.title}</span>
          </span>
          <span className="mt-0.5 block text-caption break-words text-ink-500">{n.body}</span>
          <span className="tnum mt-0.5 flex flex-wrap items-center gap-x-1.5 text-micro text-ink-400">
            <span>{n.category}</span>
            {n.code && /^KDC-/.test(n.code) ? <span>· {n.code}</span> : null}
            <span>·</span>
            <time dateTime={n.at} title={whenIst(n.at)}>{relative(n.at)}</time>
            {n.actionable ? <span className="text-caution-700">· Needs action</span> : null}
          </span>
        </span>
        {n.href ? <ExternalLink className="mt-1 hidden size-3.5 shrink-0 text-ink-300 group-hover:block" aria-hidden /> : null}
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for “${n.title}”`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {n.href ? (
            <DropdownMenuItem onSelect={onOpen}>
              <ExternalLink />
              Open record
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onSelect={() => fire(() => setRead(n.id, !n.unread), n.unread ? 'Marked as read' : 'Marked as unread', onChanged)}>
            {n.unread ? <MailOpen /> : <Mail />}
            {n.unread ? 'Mark as read' : 'Mark as unread'}
          </DropdownMenuItem>
          <DropdownMenuItem destructive onSelect={() => fire(() => deleteNotification(n.id), 'Notification deleted', onChanged)}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}
