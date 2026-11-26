'use client'
import { useCallback, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import { CheckCircle2, Copy, RotateCw, Settings2, X, XCircle } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader, Panel, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { count, percent } from '@/lib/format'
import { act, fire } from '@/lib/task'
import { cn } from '@/lib/utils'
import { getChannelHealth, getDeliveryFailures, getDeliveryStats, listDeliveries, listTemplates, retryDeliveries, retryDelivery } from '@/services/notifications.service'
import { confirmAction } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { BulkOutcome, ChannelHealth, Delivery, DeliveryChannel, DeliveryCounts, DeliveryStats, FailureReason } from '@/types'
import { AllClear, CountTabs, Kpi, KpiStrip, useListUrl } from '../kdc-store/ui'
import { relative } from '../patients/shared'
import { ChannelIcon, DeliveryBadge, channelLabel, whenIst } from './shared'

const FILTER_KEYS = ['channel', 'status', 'event', 'accountType', 'from', 'to', 'campaign']
const CH: DeliveryChannel[] = ['push', 'sms', 'email']
type Window = '24' | '168'

const rateOf = (c: DeliveryCounts) => {
  const ok = c.sent + c.delivered
  return ok + c.failed ? (ok / (ok + c.failed)) * 100 : null
}

/** Notifications → Delivery log: channel health, per-channel KPIs, failures by reason, and every push, SMS and email with retries. */
export function DeliveriesScreen() {
  const sp = useSearchParams()
  const onQueryChange = useListUrl(FILTER_KEYS)
  const [signal, reload] = useReloader()
  const [win, setWin] = useState<Window>('24')
  const [result, setResult] = useState<BulkOutcome | null>(null)
  const [campaign, setCampaign] = useState(sp.get('campaign') ?? '')
  const canRetry = can('notifications.edit')
  const fetchStats = useCallback(() => Promise.all([getDeliveryStats(24), getDeliveryStats(168)]), [])
  const fetchFailures = useCallback(() => getDeliveryFailures(Number(win)), [win])
  const stats = useResource(fetchStats, String(signal))
  const failures = useResource(fetchFailures, `${win}#${signal}`)
  const health = useResource(getChannelHealth, String(signal))
  const templates = useResource(listTemplates)
  const current: DeliveryStats | undefined = stats.data?.[win === '24' ? 0 : 1]

  const filters: FilterDef[] = useMemo(
    () => [
      { key: 'channel', label: 'Channels', options: CH.map((c) => ({ value: c, label: channelLabel(c) })) },
      { key: 'status', label: 'Statuses', options: ['queued', 'sent', 'delivered', 'failed', 'skipped'].map((s) => ({ value: s, label: s.charAt(0).toUpperCase() + s.slice(1) })) },
      { key: 'accountType', label: 'Recipients', options: [{ value: 'patient', label: 'Patients' }, { value: 'doctor', label: 'Doctors' }, { value: 'agent', label: 'Field agents' }, { value: 'admin', label: 'Admins' }, { value: 'pharmacy', label: 'Pharmacies' }] },
      { key: 'event', label: 'Events', advanced: true, options: [{ value: 'campaign', label: 'Campaign' }, { value: 'campaign.test', label: 'Campaign test' }, ...(templates.data ?? []).filter((t) => t.channels.some((c) => c.channel !== 'in_app')).map((t) => ({ value: t.event, label: t.event }))] },
      { key: 'from', label: 'From (IST)', type: 'date', advanced: true, options: [] },
      { key: 'to', label: 'To (IST)', type: 'date', advanced: true, options: [] },
    ],
    [templates.data],
  )

  const columns: Column<Delivery>[] = [
    { key: 'createdAt', header: 'When', hideable: false, cell: (d) => <time className="tnum whitespace-nowrap" dateTime={d.createdAt} title={whenIst(d.createdAt)}>{relative(d.createdAt)}</time>, csv: (d) => d.createdAt },
    { key: 'to', header: 'Recipient', cell: (d) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{d.to.name ?? '—'}</div><div className="tnum truncate text-caption text-ink-400">{d.to.accountType} · {d.to.recipient ?? 'no address'}</div></div>, csv: (d) => `${d.to.name ?? ''} (${d.to.accountType}) ${d.to.recipient ?? ''}` },
    { key: 'channel', header: 'Channel', hideBelow: 'md', cell: (d) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><ChannelIcon channel={d.channel} className="size-3.5 text-ink-400" />{channelLabel(d.channel)}</span>, csv: (d) => d.channel },
    { key: 'event', header: 'Message', hideBelow: 'lg', cell: (d) => <div className="min-w-0"><div className="truncate text-ink-700">{d.title ?? '—'}</div><div className="truncate font-mono text-micro text-ink-400">{d.event}{d.campaign ? ` · ${d.campaign}` : ''}</div></div>, csv: (d) => d.event },
    { key: 'status', header: 'Status', cell: (d) => <DeliveryBadge status={d.status} />, csv: (d) => d.status },
    { key: 'attempts', header: 'Attempts', align: 'right', hideBelow: 'xl', cell: (d) => count(d.attempts), csv: (d) => d.attempts },
    { key: 'error', header: 'Error / reason', hideBelow: 'md', cell: (d) => (d.error ? <span className={cn('line-clamp-2 text-caption break-words', d.status === 'failed' ? 'text-critical-700' : 'text-ink-500')} title={d.error}>{d.error}</span> : <span className="text-ink-300">—</span>), csv: (d) => d.error ?? '' },
    { key: 'providerMessageId', header: 'Provider message id', hideBelow: '2xl', defaultHidden: true, cell: (d) => (d.providerMessageId ? <span className="block max-w-[200px] truncate font-mono text-micro text-ink-500" title={d.providerMessageId}>{d.providerMessageId}</span> : <span className="text-ink-300">—</span>), csv: (d) => d.providerMessageId ?? '' },
    { key: 'provider', header: 'Provider', hideBelow: '2xl', defaultHidden: true, cell: (d) => d.provider ?? '—', csv: (d) => d.provider ?? '' },
  ]

  const actions = (d: Delivery): RowAction[] => [
    ...(canRetry && d.status === 'failed' ? [{ label: 'Retry', icon: RotateCw, onSelect: () => fire(() => retryDelivery(d.id), 'Queued again', reload) }] : []),
    ...(d.providerMessageId ? [{ label: 'Copy provider message id', icon: Copy, onSelect: () => void navigator.clipboard?.writeText(d.providerMessageId!).then(() => toast.success('Copied'), () => toast.error('Couldn’t copy')) }] : []),
  ]

  const bulkActions = canRetry
    ? (rows: Delivery[], clear: () => void) => {
        const failed = rows.filter((r) => r.status === 'failed')
        return (
          <Button size="sm" variant="secondary" disabled={!failed.length} onClick={() => confirmAction({ title: `Retry ${count(failed.length)} failed deliver${failed.length === 1 ? 'y' : 'ies'}?`, description: `${rows.length - failed.length ? `${count(rows.length - failed.length)} selected aren’t failed and are skipped. ` : ''}Each is queued again with fresh attempts and recorded in the audit log.`, confirmLabel: 'Retry', onConfirm: async () => { const r = await act(() => retryDeliveries(rows.map((x) => x.id)), (x) => `${count(x.done.length)} queued again${x.failed.length ? `, ${count(x.failed.length)} not` : ''}`); if (r.failed.length) setResult(r); else clear(); reload() } })}>
            <RotateCw />
            Retry failed ({count(failed.length)})
          </Button>
        )
      }
    : undefined

  const initialFilters = Object.fromEntries(FILTER_KEYS.map((k) => [k, k === 'campaign' ? campaign : (sp.get(k) ?? '')]).filter(([, v]) => v))

  return (
    <>
      <PageHeader title="Delivery log" description="Every push, SMS and email KDC+ sent, with why it failed or was skipped. Recipients are masked." />

      <ChannelHealthStrip rows={health.data} loading={!health.data && !health.error} error={health.error} />

      <CountTabs tabs={[{ key: '24' as Window, label: 'Last 24 hours' }, { key: '168' as Window, label: 'Last 7 days' }]} value={win} onChange={setWin} label="Period" />
      <KpiStrip cols={4} loading={!current}>
        {current ? (
          <>
            {CH.map((ch) => {
              const c = current[ch]
              const r = rateOf(c)
              return <Kpi key={ch} label={`${channelLabel(ch)}: sent`} value={count(c.sent + c.delivered)} hint={`${count(c.failed)} failed · ${count(c.skipped)} skipped${c.delivered ? ` · ${count(c.delivered)} delivered` : ''}`} deltaLabel={r === null ? 'No attempts' : `${percent(r, 1)} success`} tone={c.failed && r !== null && r < 95 ? 'warn' : 'default'} />
            })}
            {(() => {
              const t = CH.reduce((a, ch) => ({ queued: a.queued + current[ch].queued, sent: a.sent + current[ch].sent, delivered: a.delivered + current[ch].delivered, failed: a.failed + current[ch].failed, skipped: a.skipped + current[ch].skipped }), { queued: 0, sent: 0, delivered: 0, failed: 0, skipped: 0 })
              const r = rateOf(t)
              return <Kpi label="All channels: success rate" value={r === null ? '—' : percent(r, 1)} hint={`${count(t.failed)} failed · ${count(t.queued)} queued`} tone={t.failed ? 'alert' : 'good'} />
            })()}
          </>
        ) : null}
      </KpiStrip>

      <Panel title="Failures and skips by reason" description={win === '24' ? 'Last 24 hours' : 'Last 7 days'} className="mb-4">
        {failures.error ? <p className="text-body-sm text-critical-700">{failures.error}</p> : !failures.data ? <Skeleton className="h-48 w-full" /> : failures.data.length ? <FailureChart rows={failures.data} /> : <AllClear>No failed or skipped deliveries in this period.</AllClear>}
      </Panel>

      {campaign ? (
        <p className="mb-2 flex items-center gap-2 text-caption text-ink-600">
          Showing campaign <code className="rounded bg-ink-50 px-1">{campaign}</code>
          <button type="button" className="inline-flex items-center gap-0.5 text-brand-700 underline" onClick={() => setCampaign('')}><X className="size-3" />Show all</button>
        </p>
      ) : null}
      <DataTable
        key={campaign}
        fetcher={listDeliveries}
        columns={columns}
        rowKey={(d) => d.id}
        filters={filters}
        searchPlaceholder="Search name, mobile, email or message id"
        actions={actions}
        bulkActions={bulkActions}
        reloadSignal={signal}
        initialFilters={initialFilters}
        initialSearch={sp.get('q') ?? ''}
        initialPage={Math.max(1, Number(sp.get('page')) || 1)}
        onQueryChange={onQueryChange}
        prefsKey="notification-deliveries"
        exportName="kdc-notification-deliveries"
        emptyTitle="Nothing sent yet"
        emptyBody="Pushes, SMS and emails appear here as they are queued."
      />

      <Dialog open={Boolean(result)} onOpenChange={(o) => !o && setResult(null)}>
        {result ? (
          <DialogContent title="Retry results" description={`${count(result.done.length)} queued again, ${count(result.failed.length)} not`} className="max-w-md">
            <DialogBody>
              <ul className="space-y-1.5 pb-2 text-body-sm">
                {result.failed.map((f) => <li key={f.id} className="flex items-start gap-2"><XCircle className="mt-0.5 size-4 shrink-0 text-critical-600" aria-hidden /><span><span className="tnum font-medium text-ink-800">#{f.id}</span> <span className="text-critical-700">{f.message}</span></span></li>)}
                {result.done.map((id) => <li key={id} className="flex items-center gap-2"><CheckCircle2 className="size-4 text-vital-600" aria-hidden /><span className="tnum text-ink-700">#{id}</span><span className="text-ink-500">queued again</span></li>)}
              </ul>
            </DialogBody>
            <DialogFooter><Button onClick={() => setResult(null)}>Done</Button></DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  )
}

function ChannelHealthStrip({ rows, loading, error }: { rows: ChannelHealth[] | null; loading: boolean; error: string | null }) {
  const canSettings = can('settings.view')
  if (error) return <p className="mb-3 rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">Couldn’t check the channels: {error}</p>
  if (loading || !rows) return <div className="mb-4 grid gap-2.5 sm:grid-cols-3">{CH.map((c) => <Skeleton key={c} className="h-[112px] w-full" />)}</div>
  return (
    <section aria-label="Channel health" className="mb-4 grid gap-2.5 sm:grid-cols-3">
      {rows.map((h) => {
        const [label, tone] = !h.channelOn ? ['Off in Settings', 'neutral' as const] : !h.configured ? ['Not configured', 'danger' as const] : !h.enabled ? ['Disabled', 'pending' as const] : !h.usable ? [`Not usable (${h.status})`, 'danger' as const] : ['Healthy', 'success' as const]
        return (
          <div key={h.channel} className={cn('min-w-0 rounded-tile bg-white px-4 py-3 shadow-tile', !h.healthy && 'ring-1 ring-critical-100')}>
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5 text-body-sm font-semibold text-ink-800"><ChannelIcon channel={h.channel} className="size-4 text-ink-400" />{channelLabel(h.channel)}</span>
              <StatusBadge label={label} tone={tone} />
            </div>
            <div className="mt-0.5 truncate text-caption text-ink-400">{h.label}</div>
            <dl className="tnum mt-2 space-y-0.5 text-caption">
              <div className="flex justify-between gap-2"><dt className="text-ink-500">Last success</dt><dd className="truncate text-ink-700" title={whenIst(h.lastSuccessAt)}>{h.lastSuccessAt ? relative(h.lastSuccessAt) : 'Never'}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-ink-500">Last failure</dt><dd className="truncate text-ink-700" title={h.lastFailureReason ?? ''}>{h.lastFailureAt ? relative(h.lastFailureAt) : 'None'}</dd></div>
              {h.lastFailureReason ? <div className="truncate text-critical-700" title={h.lastFailureReason}>{h.lastFailureReason}</div> : null}
              {h.queued ? <div className="text-caution-700">{count(h.queued)} queued</div> : null}
            </dl>
            {canSettings && !h.healthy ? <Link href="/settings?tab=integrations" className="mt-1.5 inline-flex items-center gap-1 text-caption font-medium text-brand-700 underline"><Settings2 className="size-3" />Settings → Integrations</Link> : null}
          </div>
        )
      })}
    </section>
  )
}

const BAR = { failed: 'bg-critical-500', skipped: 'bg-ink-300' }

/** One bar per reason (most common first), failed in red, skipped in grey, with the count beside it. */
function FailureChart({ rows }: { rows: FailureReason[] }) {
  const data = rows.slice(0, 8)
  const max = Math.max(...data.map((r) => r.count), 1)
  return (
    <div>
      <ul className="space-y-2.5" aria-label="Failures and skips by reason">
        {data.map((r) => (
          <li key={`${r.channel}${r.status}${r.reason}`} className="grid grid-cols-1 gap-1 sm:grid-cols-[minmax(0,320px)_minmax(0,1fr)] sm:items-center sm:gap-3">
            <span className="flex min-w-0 items-center gap-1.5 text-caption text-ink-600" title={r.reason}>
              <ChannelIcon channel={r.channel} className="size-3.5 shrink-0 text-ink-400" />
              <span className="truncate">{r.reason}</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-ink-50">
                <span className={cn('block h-full rounded-full', BAR[r.status])} style={{ width: `${Math.max(2, (r.count / max) * 100)}%` }} />
              </span>
              <span className="tnum w-10 shrink-0 text-right text-caption font-semibold text-ink-800">{count(r.count)}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-4 text-caption text-ink-500"><span className="inline-flex items-center gap-1.5"><span className={cn('size-2 rounded-full', BAR.failed)} />Failed (provider refused)</span><span className="inline-flex items-center gap-1.5"><span className={cn('size-2 rounded-full', BAR.skipped)} />Skipped (not sent on purpose)</span></div>
    </div>
  )
}
