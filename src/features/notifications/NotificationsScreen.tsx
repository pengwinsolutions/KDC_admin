'use client'
import { useRouter } from 'next/navigation'
import { Ban, CheckCheck, Mail, MailOpen, Megaphone, Send, Trash2 } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useReloader } from '@/hooks/useReloader'
import { count, dateTime, fromDateTimeInputs, toDateInput, toTimeInput } from '@/lib/format'
import { nowIso, DAY } from '@/lib/clock'
import { opts, plainOpts } from '@/lib/options'
import { act, fire } from '@/lib/task'
import { cancelCampaign, createCampaign, deleteCampaign, deleteNotification, listCampaigns, listNotifications, markAllRead, sendCampaign, setRead } from '@/services/notifications.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import type { AdminNotification, Campaign } from '@/types'

const inboxFilters: FilterDef[] = [
  { key: 'category', label: 'Categories', options: plainOpts(['Verification', 'Payments', 'Support', 'Pharmacy', 'Diagnostics', 'System']) },
  { key: 'read', label: 'Read state', options: [{ value: 'unread', label: 'Unread' }, { value: 'read', label: 'Read' }] },
]
const campaignFilters: FilterDef[] = [
  { key: 'status', label: 'Statuses', options: opts(['draft', 'scheduled', 'sent', 'cancelled']) },
  { key: 'channel', label: 'Channels', options: plainOpts(['Push', 'SMS', 'Email', 'WhatsApp']) },
]

export function NotificationsScreen() {
  const router = useRouter()
  const [signal, reload] = useReloader()

  const open = (n: AdminNotification) => {
    if (n.unread) setRead(n.id, false).then(reload, () => undefined)
    if (n.href) router.push(n.href)
  }

  const inboxColumns: Column<AdminNotification>[] = [
    { key: 'title', header: 'Notification', sortable: true, cell: (n) => <div className="flex min-w-0 items-start gap-2">{n.unread ? <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand-600" aria-label="Unread" /> : <span className="size-2 shrink-0" />}<div className="min-w-0"><div className={n.unread ? 'truncate font-semibold text-ink-900' : 'truncate text-ink-700'}>{n.title}</div><div className="truncate text-caption text-ink-400">{n.body}</div></div></div>, csv: (n) => n.title },
    { key: 'category', header: 'Category', sortable: true, hideBelow: 'md', cell: (n) => n.category, csv: (n) => n.category },
    { key: 'at', header: 'Received', sortable: true, cell: (n) => <span className="whitespace-nowrap">{dateTime(n.at)}</span>, csv: (n) => dateTime(n.at) },
  ]
  const inboxActions = (n: AdminNotification): RowAction[] => [
    { label: n.unread ? 'Mark as read' : 'Mark as unread', icon: n.unread ? MailOpen : Mail, onSelect: () => fire(() => setRead(n.id, !n.unread), n.unread ? 'Marked as read' : 'Marked as unread', reload) },
    { label: 'Delete', icon: Trash2, destructive: true, onSelect: () => fire(() => deleteNotification(n.id), 'Notification deleted', reload) },
  ]

  const compose = () => {
    const tomorrow = new Date(new Date(nowIso()).getTime() + DAY).toISOString()
    openForm<{ title: string; body: string; audience: string; channel: string; timing: string; date: string; time: string }>({
      title: 'New campaign',
      description: 'Send a broadcast to patients or doctors.',
      fields: [
        { name: 'title', label: 'Title', required: true, full: true },
        { name: 'body', label: 'Message', type: 'textarea', required: true, full: true },
        { name: 'audience', label: 'Audience', type: 'select', required: true, options: plainOpts(['All patients', 'KDC+ Plus members', 'Non-members', 'All doctors', 'Hyderabad patients']) },
        { name: 'channel', label: 'Channel', type: 'select', required: true, options: plainOpts(['Push', 'SMS', 'Email', 'WhatsApp']) },
        { name: 'timing', label: 'When', type: 'select', required: true, full: true, options: [{ value: 'sent', label: 'Send now' }, { value: 'scheduled', label: 'Schedule' }, { value: 'draft', label: 'Save as draft' }] },
        { name: 'date', label: 'Schedule date', type: 'date', hint: 'Used when scheduling' },
        { name: 'time', label: 'Schedule time', type: 'time', hint: 'Used when scheduling' },
      ],
      initial: { timing: 'sent', date: toDateInput(tomorrow), time: toTimeInput(tomorrow) },
      submitLabel: 'Create campaign',
      onSubmit: async ({ timing, date, time, ...v }) => {
        await act(() => createCampaign({ ...v, status: timing as Campaign['status'], scheduledAt: timing === 'scheduled' && date && time ? fromDateTimeInputs(date, time) : nowIso() }), timing === 'sent' ? 'Campaign sent' : timing === 'scheduled' ? 'Campaign scheduled' : 'Draft saved')
        reload()
      },
    })
  }

  const campaignColumns: Column<Campaign>[] = [
    { key: 'title', header: 'Campaign', sortable: true, cell: (c) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{c.title}</div><div className="truncate text-caption text-ink-400">{c.body}</div></div>, csv: (c) => c.title },
    { key: 'audience', header: 'Audience', sortable: true, hideBelow: 'md', cell: (c) => c.audience, csv: (c) => c.audience },
    { key: 'channel', header: 'Channel', sortable: true, hideBelow: 'lg', cell: (c) => c.channel, csv: (c) => c.channel },
    { key: 'scheduledAt', header: 'Date', sortable: true, cell: (c) => <span className="whitespace-nowrap">{dateTime(c.scheduledAt)}</span>, csv: (c) => dateTime(c.scheduledAt) },
    { key: 'reached', header: 'Reached', sortable: true, align: 'right', hideBelow: 'lg', cell: (c) => (c.reached ? count(c.reached) : '—'), csv: (c) => c.reached },
    { key: 'status', header: 'Status', sortable: true, cell: (c) => <StatusBadge status={c.status} />, csv: (c) => c.status },
  ]
  const campaignActions = (c: Campaign): RowAction[] => [
    ...(c.status === 'draft' || c.status === 'scheduled' ? [{ label: 'Send now', icon: Send, onSelect: () => fire(() => sendCampaign(c.id), 'Campaign sent', reload) }] : []),
    ...(c.status === 'scheduled' ? [{ label: 'Cancel', icon: Ban, onSelect: () => fire(() => cancelCampaign(c.id), 'Campaign cancelled', reload) }] : []),
    { label: 'Delete', icon: Trash2, destructive: true, onSelect: () => confirmAction({ title: `Delete “${c.title}”?`, confirmLabel: 'Delete', destructive: true, onConfirm: async () => { await act(() => deleteCampaign(c.id), 'Campaign deleted'); reload() } }) },
  ]

  return (
    <>
      <PageHeader title="Notifications" description="Operational alerts for the team, and broadcast campaigns to users." actions={<>
        <Button variant="secondary" onClick={() => fire(markAllRead, 'All notifications marked as read', reload)}><CheckCheck />Mark all as read</Button>
        <Button onClick={compose}><Megaphone />New campaign</Button>
      </>} />
      <Tabs defaultValue="inbox">
        <TabsList>
          <TabsTrigger value="inbox">Inbox</TabsTrigger>
          <TabsTrigger value="campaigns">Campaigns</TabsTrigger>
        </TabsList>
        <TabsContent value="inbox"><DataTable fetcher={listNotifications} columns={inboxColumns} rowKey={(n) => n.id} filters={inboxFilters} searchPlaceholder="Search notifications" onRowClick={open} actions={inboxActions} reloadSignal={signal} defaultSort={{ key: 'at', dir: 'desc' }} emptyTitle="You’re all caught up" /></TabsContent>
        <TabsContent value="campaigns"><DataTable fetcher={listCampaigns} columns={campaignColumns} rowKey={(c) => c.id} filters={campaignFilters} searchPlaceholder="Search campaigns" actions={campaignActions} reloadSignal={signal} defaultSort={{ key: 'scheduledAt', dir: 'desc' }} exportName="kdc-campaigns" emptyTitle="No campaigns yet" /></TabsContent>
      </Tabs>
    </>
  )
}
