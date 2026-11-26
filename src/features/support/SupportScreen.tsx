'use client'
import { useCallback, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { AlertCircle, Clock4, Inbox, LifeBuoy, Send, UserX } from 'lucide-react'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { ErrorState, PageHeader, StatRow, StatTile, StatusBadge, type Tone } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Label, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { count, dateTime } from '@/lib/format'
import { opts, plainOpts } from '@/lib/options'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { SUPPORT_AGENTS } from '@/services/reference.service'
import { assignTicket, getSupportStats, getTicket, listTickets, replyTicket, setTicketPriority, setTicketStatus } from '@/services/support.service'
import type { SupportTicket, TicketPriority, TicketStatus } from '@/types'

const PRIORITY_TONE: Record<TicketPriority, Tone> = { Low: 'neutral', Medium: 'info', High: 'pending', Urgent: 'pending' }
const STATUSES = opts(['open', 'in_progress', 'waiting', 'resolved', 'closed'])
const PRIORITIES = plainOpts(['Low', 'Medium', 'High', 'Urgent'])

const filters: FilterDef[] = [
  { key: 'status', label: 'Statuses', options: STATUSES },
  { key: 'priority', label: 'Priorities', options: PRIORITIES },
  { key: 'requesterType', label: 'Requesters', options: plainOpts(['Patient', 'Doctor']) },
  { key: 'assigned', label: 'Assignment', options: [{ value: 'yes', label: 'Assigned' }, { value: 'no', label: 'Unassigned' }] },
]

const columns: Column<SupportTicket>[] = [
  { key: 'id', header: 'Ticket', sortable: true, cell: (t) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{t.id}</span>, csv: (t) => t.id },
  { key: 'subject', header: 'Subject', sortable: true, cell: (t) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{t.subject}</div><div className="truncate text-caption text-ink-400">{t.requesterType}: {t.requesterName}</div></div>, csv: (t) => t.subject },
  { key: 'category', header: 'Category', sortable: true, hideBelow: 'lg', cell: (t) => t.category, csv: (t) => t.category },
  { key: 'priority', header: 'Priority', sortable: true, cell: (t) => <StatusBadge label={t.priority} tone={PRIORITY_TONE[t.priority]} />, csv: (t) => t.priority },
  { key: 'assignee', header: 'Assignee', hideBelow: 'md', cell: (t) => t.assignee ?? <span className="text-ink-300">Unassigned</span>, csv: (t) => t.assignee ?? '' },
  { key: 'updatedAt', header: 'Updated', sortable: true, hideBelow: 'lg', cell: (t) => <span className="whitespace-nowrap">{dateTime(t.updatedAt)}</span>, csv: (t) => dateTime(t.updatedAt) },
  { key: 'status', header: 'Status', sortable: true, cell: (t) => <StatusBadge status={t.status} />, csv: (t) => t.status },
]

export function SupportScreen() {
  // ?open=<ticket code> opens that ticket (links from the notification inbox).
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const [selectedId, setSelectedId] = useState<string | null>(params.get('open'))
  const close = () => {
    setSelectedId(null)
    if (params.get('open')) router.replace(pathname, { scroll: false })
  }
  const [signal, reload] = useReloader()
  const stats = useResource(getSupportStats, String(signal))
  const s = stats.data
  return (
    <>
      <PageHeader title="Support tickets" description="Requests from patients and doctors." />
      <StatRow loading={!s} count={5}>
        {s ? (
          <>
            <StatTile label="Open" value={count(s.open)} icon={Inbox} />
            <StatTile label="In progress" value={count(s.inProgress)} icon={Clock4} />
            <StatTile label="Waiting on requester" value={count(s.waiting)} icon={LifeBuoy} />
            <StatTile label="Unassigned" value={count(s.unassigned)} icon={UserX} />
            <StatTile label="Urgent, unresolved" value={count(s.urgent)} icon={AlertCircle} />
          </>
        ) : null}
      </StatRow>
      <DataTable fetcher={listTickets} columns={columns} rowKey={(t) => t.id} filters={filters} searchPlaceholder="Search ticket, subject, person" onRowClick={(t) => setSelectedId(t.id)} reloadSignal={signal} defaultSort={{ key: 'updatedAt', dir: 'desc' }} exportName="kdc-support-tickets" emptyTitle="No tickets" />
      <Sheet open={Boolean(selectedId)} onOpenChange={(o) => !o && close()}>
        {selectedId ? <TicketDrawer key={selectedId} id={selectedId} onChanged={reload} /> : null}
      </Sheet>
    </>
  )
}

function TicketDrawer({ id, onChanged }: { id: string; onChanged: () => void }) {
  const fetcher = useCallback(() => getTicket(id), [id])
  const { data: t, error, reload } = useResource(fetcher, id)
  const [text, setText] = useState('')
  const [internal, setInternal] = useState(false)
  const [busy, setBusy] = useState(false)
  const [invalid, setInvalid] = useState(false)

  if (error) return <SheetContent title="Ticket"><ErrorState message={error} onRetry={reload} /></SheetContent>
  if (!t) return <SheetContent title="Ticket"><Skeleton className="h-64" /></SheetContent>

  const after = () => {
    reload()
    onChanged()
  }
  const change = (task: () => Promise<unknown>, msg: string) => act(task, msg).then(after).catch(() => undefined)

  async function send() {
    if (!text.trim()) return setInvalid(true)
    setBusy(true)
    try {
      await act(() => replyTicket(id, text.trim(), internal), internal ? 'Note added' : 'Reply sent')
      setText('')
      after()
    } catch {
      /* toast already shown */
    } finally {
      setBusy(false)
    }
  }

  return (
    <SheetContent title={t.subject} description={`${t.id} · ${t.category}`} badge={<StatusBadge status={t.status} />} footer={
      <div className="w-full">
        <Label htmlFor="reply">{internal ? 'Internal note' : 'Reply'}</Label>
        <Textarea id="reply" value={text} onChange={(e) => { setText(e.target.value); setInvalid(false) }} placeholder={internal ? 'Visible to the team only' : `Reply to ${t.requesterName}`} aria-invalid={invalid} />
        {invalid ? <p className="mt-1 text-caption text-critical-700">Write something first.</p> : null}
        <div className="mt-2 flex items-center justify-between gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-caption text-ink-500"><Switch checked={internal} onCheckedChange={setInternal} aria-label="Internal note" />Internal note</label>
          <Button onClick={send} disabled={busy}><Send />{busy ? 'Sending…' : internal ? 'Add note' : 'Send reply'}</Button>
        </div>
      </div>
    }>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div><Label>Status</Label><Select ariaLabel="Status" value={t.status} onValueChange={(v) => change(() => setTicketStatus(id, v as TicketStatus), 'Status updated')} options={STATUSES} /></div>
        <div><Label>Priority</Label><Select ariaLabel="Priority" value={t.priority} onValueChange={(v) => change(() => setTicketPriority(id, v as TicketPriority), 'Priority updated')} options={PRIORITIES} /></div>
        <div><Label>Assignee</Label><Select ariaLabel="Assignee" value={t.assignee ?? ''} placeholder="Unassigned" onValueChange={(v) => v && change(() => assignTicket(id, v), `Assigned to ${v}`)} options={plainOpts(SUPPORT_AGENTS)} /></div>
      </div>
      <p className="tnum mt-3 text-caption text-ink-400">Raised by {t.requesterName} ({t.requesterType}) on {dateTime(t.createdAt)}</p>
      <ol className="mt-3 space-y-3">
        {t.thread.map((m) => (
          <li key={m.id} className={cn('rounded-tile px-3.5 py-2.5', m.from === 'requester' ? 'bg-ink-50' : m.from === 'note' ? 'bg-caution-50' : 'bg-brand-50')}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-caption font-medium text-ink-800">{m.name}{m.from === 'note' ? ' · internal note' : ''}</span>
              <span className="tnum text-micro text-ink-400">{dateTime(m.at)}</span>
            </div>
            <p className="mt-1 text-body-sm text-ink-700">{m.text}</p>
          </li>
        ))}
      </ol>
    </SheetContent>
  )
}
