'use client'
import { useCallback, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { AlertTriangle, Ban, CalendarClock, CheckCircle2, Eye, Megaphone, Pencil, Percent, Plus, Send, ThumbsDown, ThumbsUp, Trash2, Users, XCircle } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { count, percent } from '@/lib/format'
import { act } from '@/lib/task'
import { bulkCampaigns, fetchCampaigns, getCampaignStats } from '@/services/notifications.service'
import { confirmAction } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { BulkOutcome, CampaignRecord, CampaignState, ListParams } from '@/types'
import { CountTabs, deltaPct, Kpi, KpiStrip, useListUrl, useUrlSync } from '../kdc-store/ui'
import { approveFlow, cancelFlow, deleteFlow, rejectFlow, submitFlow } from './campaign-actions'
import { CampaignBadge, ChannelIcon, whenIst } from './shared'

type Tab = '' | CampaignState
const TABS: { key: Tab; label: string }[] = [
  { key: '', label: 'All' },
  { key: 'pending_approval', label: 'Pending approval' },
  { key: 'draft', label: 'Drafts' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'sent', label: 'Sent' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'cancelled', label: 'Cancelled' },
]

const filters: FilterDef[] = [
  { key: 'channel', label: 'Channels', options: [{ value: 'push', label: 'Push' }, { value: 'sms', label: 'SMS' }, { value: 'email', label: 'Email' }, { value: 'in_app', label: 'In-app' }] },
  { key: 'audience', label: 'Audiences', options: [{ value: 'all_patients', label: 'All patients' }, { value: 'members', label: 'KDC+ Plus subscribers' }, { value: 'non_members', label: 'Non-subscribers' }, { value: 'all_doctors', label: 'All doctors' }, { value: 'city_patients', label: 'Patients in a city' }] },
]

const columns: Column<CampaignRecord>[] = [
  { key: 'title', header: 'Campaign', hideable: false, cell: (c) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{c.title}</div><div className="tnum truncate text-caption text-ink-400">{c.id} · {c.body}</div></div>, csv: (c) => c.title },
  { key: 'channel', header: 'Channel', hideBelow: 'md', cell: (c) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><ChannelIcon channel={c.channelKey} className="size-3.5 text-ink-400" />{c.channel}</span>, csv: (c) => c.channel },
  { key: 'audience', header: 'Audience', hideBelow: 'lg', cell: (c) => c.audience, csv: (c) => c.audience },
  { key: 'when', header: 'When', cell: (c) => <span className="tnum whitespace-nowrap">{c.status === 'sent' ? whenIst(c.sentAt) : c.scheduledAt ? whenIst(c.scheduledAt) : <span className="text-ink-400">On approval</span>}</span>, csv: (c) => c.sentAt ?? c.scheduledAt ?? '' },
  { key: 'reached', header: 'Reached', align: 'right', hideBelow: 'md', cell: (c) => (c.status === 'sent' || c.status === 'sending' ? count(c.reached) : <span className="text-ink-300">—</span>), csv: (c) => c.reached },
  { key: 'failed', header: 'Failed', align: 'right', hideBelow: '2xl', defaultHidden: true, cell: (c) => (c.failed ? <span className="text-critical-700">{count(c.failed)}</span> : '—'), csv: (c) => c.failed },
  { key: 'people', header: 'Maker → approver', hideBelow: 'xl', cell: (c) => <span className="text-caption text-ink-500">{c.createdBy?.name ?? '—'}{c.approvedBy ? ` → ${c.approvedBy.name}` : c.rejectedBy ? ` ✕ ${c.rejectedBy.name}` : ''}</span>, csv: (c) => `${c.createdBy?.name ?? ''} → ${c.approvedBy?.name ?? c.rejectedBy?.name ?? ''}` },
  { key: 'status', header: 'Status', cell: (c) => <CampaignBadge status={c.status} />, csv: (c) => c.status },
]

/** Notifications → Campaigns: KPIs for the last 30 days, status tabs with counts, maker-checker actions. */
export function CampaignsScreen() {
  const router = useRouter()
  const sp = useSearchParams()
  const sync = useUrlSync()
  const onQueryChange = useListUrl(['channel', 'audience'])
  const [signal, reload] = useReloader()
  const stats = useResource(getCampaignStats, String(signal))
  const [tab, setTab] = useState<Tab>((TABS.find((t) => t.key === sp.get('status'))?.key ?? '') as Tab)
  const [result, setResult] = useState<(BulkOutcome & { verb: string; names: Record<string, string> }) | null>(null)
  const canEdit = can('notifications.edit')
  const canApprove = can('notifications.approve')
  const s = stats.data

  const fetcher = useCallback((p: ListParams) => fetchCampaigns({ ...p, filters: { ...p.filters, status: tab || undefined } }), [tab])
  const pick = (t: Tab) => {
    setTab(t)
    sync({ status: t, page: 1 })
  }

  const runBulk = async (rows: CampaignRecord[], what: 'cancel' | 'delete', clear: () => void) => {
    const names = Object.fromEntries(rows.map((r) => [r.id, r.title]))
    const verb = what === 'cancel' ? 'cancelled' : 'deleted'
    const r = await act(() => bulkCampaigns(rows.map((x) => x.id), what), (x) => `${count(x.done.length)} ${verb}${x.failed.length ? `, ${count(x.failed.length)} not` : ''}`)
    if (r.failed.length) setResult({ ...r, verb, names })
    else clear()
    reload()
  }

  const bulkActions = canEdit
    ? (rows: CampaignRecord[], clear: () => void) => (
        <>
          <Button size="sm" variant="secondary" onClick={() => confirmAction({ title: `Cancel ${count(rows.length)} campaign${rows.length === 1 ? '' : 's'}?`, description: 'Drafts, pending, rejected and scheduled campaigns are cancelled; sent ones are skipped. Each is recorded in the audit log.', confirmLabel: 'Cancel campaigns', destructive: true, onConfirm: () => runBulk(rows, 'cancel', clear) })}>
            <Ban />
            Cancel
          </Button>
          <Button size="sm" variant="destructive-soft" onClick={() => confirmAction({ title: `Delete ${count(rows.length)} campaign${rows.length === 1 ? '' : 's'}?`, description: 'Only drafts, rejected and cancelled campaigns are deleted; the rest are skipped.', confirmLabel: 'Delete', destructive: true, onConfirm: () => runBulk(rows, 'delete', clear) })}>
            <Trash2 />
            Delete
          </Button>
        </>
      )
    : undefined

  const actions = (c: CampaignRecord): RowAction[] => {
    const editable = c.status === 'draft' || c.status === 'rejected'
    return [
      { label: 'View', icon: Eye, onSelect: () => router.push(`/notifications/campaigns/${c.id}`) },
      ...(canEdit && editable ? [{ label: 'Edit', icon: Pencil, onSelect: () => router.push(`/notifications/campaigns/${c.id}/edit`) }, { label: 'Submit for approval', icon: Send, onSelect: () => submitFlow(c, reload) }] : []),
      ...(canApprove && c.status === 'pending_approval' && !c.youCannotApprove ? [{ label: 'Approve', icon: ThumbsUp, onSelect: () => approveFlow(c, reload) }, { label: 'Reject', icon: ThumbsDown, destructive: true, onSelect: () => rejectFlow(c, reload) }] : []),
      ...(canEdit && ['draft', 'pending_approval', 'scheduled', 'rejected'].includes(c.status) ? [{ label: 'Cancel', icon: Ban, onSelect: () => cancelFlow(c, reload) }] : []),
      ...(canEdit && ['draft', 'cancelled', 'rejected'].includes(c.status) ? [{ label: 'Delete', icon: Trash2, destructive: true, onSelect: () => deleteFlow(c, reload) }] : []),
    ]
  }

  const rate = s?.last30.deliveryRate
  const prevRate = s?.previous30.deliveryRate
  return (
    <>
      <PageHeader
        title="Campaigns"
        description="Broadcasts to patients and doctors who opted in. Every campaign is approved by someone other than its maker."
        actions={canEdit ? <Button onClick={() => router.push('/notifications/campaigns/new')}><Plus />New campaign</Button> : undefined}
      />

      {stats.error ? (
        <p className="mb-3 rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">Couldn’t load the summary: {stats.error} <button type="button" className="underline" onClick={stats.reload}>Retry</button></p>
      ) : (
        <KpiStrip cols={5} loading={!s}>
          {s ? (
            <>
              <Kpi label="Sent (30 days)" value={count(s.last30.campaigns)} delta={deltaPct(s.last30.campaigns, s.previous30.campaigns)} deltaLabel="vs previous 30" icon={Megaphone} />
              <Kpi label="People reached" value={count(s.last30.reach)} delta={deltaPct(s.last30.reach, s.previous30.reach)} deltaLabel="vs previous 30" icon={Users} />
              <Kpi label="Delivery rate" value={rate === null || rate === undefined ? '—' : percent(rate, 1)} hint={rate === null || rate === undefined ? 'No deliveries yet' : prevRate !== null && prevRate !== undefined ? `${rate >= prevRate ? '+' : '−'}${Math.abs(rate - prevRate).toFixed(1)} pts vs previous` : 'Accepted by the provider'} icon={Percent} tone={rate !== null && rate !== undefined && rate < 95 ? 'warn' : 'default'} />
              <Kpi label="Failures (30 days)" value={count(s.last30.failed)} hint={`${count(s.last30.skipped)} skipped (opt-out, no device)`} delta={deltaPct(s.last30.failed, s.previous30.failed)} upIsGood={false} icon={XCircle} tone={s.last30.failed ? 'alert' : 'default'} href={s.last30.failed ? '/notifications/deliveries?status=failed&event=campaign' : undefined} />
              <Kpi label="Next scheduled" value={s.nextScheduled ? whenIst(s.nextScheduled.scheduledAt) : 'None'} hint={s.nextScheduled ? `${s.nextScheduled.channel} · ${s.nextScheduled.title}` : `${count(s.byStatus.pending_approval)} pending approval`} icon={CalendarClock} href={s.nextScheduled ? `/notifications/campaigns/${s.nextScheduled.id}` : undefined} />
            </>
          ) : null}
        </KpiStrip>
      )}

      {s && canApprove && s.byStatus.pending_approval > 0 && tab !== 'pending_approval' ? (
        <p className="mb-3 flex items-center gap-2 rounded-chip bg-caution-50 px-3 py-2 text-body-sm text-caution-800" role="status">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          {count(s.byStatus.pending_approval)} campaign{s.byStatus.pending_approval === 1 ? '' : 's'} waiting for approval.
          <button type="button" className="ml-auto font-medium underline" onClick={() => pick('pending_approval')}>Review</button>
        </p>
      ) : null}

      <CountTabs tabs={TABS.map((t) => ({ ...t, count: s ? (t.key ? s.byStatus[t.key] : s.total) : null, tone: t.key === 'pending_approval' ? ('warn' as const) : t.key === 'rejected' ? ('alert' as const) : undefined }))} value={tab} onChange={pick} label="Campaign status" />

      <DataTable
        key={tab}
        fetcher={fetcher}
        columns={columns}
        rowKey={(c) => c.id}
        filters={filters}
        searchPlaceholder="Search title, text or code"
        onRowClick={(c) => router.push(`/notifications/campaigns/${c.id}`)}
        actions={actions}
        bulkActions={bulkActions}
        reloadSignal={signal}
        initialFilters={Object.fromEntries(['channel', 'audience'].map((k) => [k, sp.get(k) ?? '']).filter(([, v]) => v))}
        initialSearch={sp.get('q') ?? ''}
        initialPage={Math.max(1, Number(sp.get('page')) || 1)}
        onQueryChange={onQueryChange}
        prefsKey="campaigns"
        exportName="kdc-campaigns"
        emptyTitle={tab ? 'No campaigns here' : 'No campaigns yet'}
        emptyBody={canEdit ? 'Write one with “New campaign”; someone with approval rights sends it.' : undefined}
      />

      <Dialog open={Boolean(result)} onOpenChange={(o) => !o && setResult(null)}>
        {result ? (
          <DialogContent title="Bulk action results" description={`${count(result.done.length)} ${result.verb}, ${count(result.failed.length)} not changed`} className="max-w-md">
            <DialogBody>
              <ul className="space-y-1.5 pb-2 text-body-sm">
                {result.failed.map((f) => (
                  <li key={f.id} className="flex items-start gap-2"><XCircle className="mt-0.5 size-4 shrink-0 text-critical-600" aria-hidden /><span><span className="font-medium text-ink-800">{result.names[f.id] ?? f.id}</span> <span className="text-critical-700">{f.message}</span></span></li>
                ))}
                {result.done.map((id) => (
                  <li key={id} className="flex items-center gap-2"><CheckCircle2 className="size-4 text-vital-600" aria-hidden /><span className="text-ink-700">{result.names[id] ?? id}</span><span className="text-ink-500">{result.verb}</span></li>
                ))}
              </ul>
            </DialogBody>
            <DialogFooter><Button onClick={() => setResult(null)}>Done</Button></DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  )
}
