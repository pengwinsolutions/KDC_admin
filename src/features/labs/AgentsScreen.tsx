'use client'
import { useCallback, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Activity, Banknote, Bike, CheckCircle2, ClipboardList, Copy, Eye, Gauge, Pencil, Power, ShieldAlert, Timer, UserPlus, Users, XCircle } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { count, rupee } from '@/lib/format'
import { plainOpts } from '@/lib/options'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { AGENT_SERVICES, bulkAgents, exportAgents, getAgentStats, LIVE_STATE_LABEL, listAgents, SERVICE_LABEL, type AgentBulkResult, type FieldAgentRow } from '@/services/agents.service'
import { CITIES } from '@/services/reference.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { SortDir } from '@/types'
import { Kpi } from '../kdc-store/ui'
import { usePatientUrl, When } from '../patients/shared'
import { activateAgent, deactivateAgent, deactivateReason, editAgentHref, recordDeposit } from './AgentDetailScreen'
import { AGENTS_TITLE, AgentCell, AgentContactCell, AgentStatusBadge, CASH_WARN_TOTAL, CashCell, DeliveriesCell, LiveState, LoadCell, ON_TIME_TARGET, OnTimeCell, OVERLOADED_PCT, pctText, ServiceBadges } from './agent-shared'

const FILTER_KEYS = ['service', 'city', 'status', 'liveState', 'hasCash', 'pincode', 'utilisationMin', 'onTimeBelow'] as const

/** Saved views: presets of filters, kept in the URL as ?view=. */
const VIEWS: { key: string; label: string; hint: string; filters: Record<string, string> }[] = [
  { key: 'all', label: 'All', hint: 'Every agent in the pool', filters: {} },
  { key: 'on_duty', label: 'On duty now', hint: 'Collecting, on the way or with jobs left today', filters: { liveState: 'on_duty' } },
  { key: 'delivery', label: 'Delivery agents', hint: 'Agents with the Medicine delivery skill (KDC+ fleet for pharmacy orders)', filters: { service: 'medicine_delivery' } },
  { key: 'idle', label: 'Idle today', hint: 'Active, nothing open: available to assign', filters: { liveState: 'idle' } },
  { key: 'overloaded', label: 'Overloaded', hint: `${OVERLOADED_PCT}%+ of their daily capacity`, filters: { utilisationMin: String(OVERLOADED_PCT) } },
  { key: 'cash', label: 'Holding cash', hint: 'Cash collected, not yet deposited', filters: { hasCash: 'true' } },
  { key: 'late', label: 'Low on-time', hint: `Under ${ON_TIME_TARGET}% on time over 30 days`, filters: { onTimeBelow: String(ON_TIME_TARGET) } },
  { key: 'inactive', label: 'Inactive', hint: 'Deactivated: no new jobs', filters: { status: 'inactive' } },
]
const same = (a: Record<string, string>, b: Record<string, string>) => {
  const clean = (o: Record<string, string>) => Object.entries(o).filter(([, v]) => v).sort(([x], [y]) => x.localeCompare(y))
  return JSON.stringify(clean(a)) === JSON.stringify(clean(b))
}
const viewOf = (filters: Record<string, string>) => VIEWS.find((v) => same(v.filters, filters))?.key ?? null

const filters: FilterDef[] = [
  { key: 'service', label: 'Skills', options: AGENT_SERVICES.map((value) => ({ value, label: SERVICE_LABEL[value] })) },
  { key: 'city', label: 'Cities', options: plainOpts(CITIES.map((c) => c.city)) },
  { key: 'status', label: 'Statuses', options: [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }, { value: 'blocked', label: 'Account blocked' }] },
  { key: 'liveState', label: 'Live states', options: [{ value: 'on_duty', label: 'On duty (any)' }, ...Object.entries(LIVE_STATE_LABEL).map(([value, label]) => ({ value, label }))] },
  { key: 'hasCash', label: 'Cash in hand', advanced: true, options: [{ value: 'true', label: 'Holding cash' }, { value: 'false', label: 'Reconciled' }] },
  { key: 'pincode', label: 'Covers pincode', type: 'number', min: 100000, max: 999999, advanced: true, options: [] },
  { key: 'utilisationMin', label: 'Utilisation at least (%)', type: 'number', min: 0, max: 200, advanced: true, options: [] },
  { key: 'onTimeBelow', label: 'On-time below (%)', type: 'number', min: 1, max: 100, advanced: true, options: [] },
]

const columns: Column<FieldAgentRow>[] = [
  { key: 'name', header: 'Agent', sortable: true, hideable: false, cell: (a) => <AgentCell a={a} /> },
  { key: 'services', header: 'Skills', hideBelow: 'lg', cell: (a) => <ServiceBadges services={a.services} /> },
  { key: 'contact', header: 'Contact', hideBelow: 'xl', cell: (a) => <AgentContactCell a={a} /> },
  { key: 'liveState', header: 'Live state', sortable: true, cell: (a) => <LiveState state={a.liveState} job={a.currentJob} /> },
  { key: 'jobsToday', header: 'Today', sortable: true, hideBelow: 'md', cell: (a) => <LoadCell a={a} /> },
  { key: 'cashInHand', header: 'Cash in hand', sortable: true, align: 'right', cell: (a) => <CashCell amount={a.cashInHand} /> },
  { key: 'deliveries', header: 'Deliveries · 30d', align: 'right', hideBelow: 'xl', cell: (a) => <DeliveriesCell d={a.deliveries} delivers={a.services.includes('medicine_delivery')} /> },
  { key: 'onTimePct', header: 'On time · 30d', sortable: true, align: 'right', hideBelow: 'md', cell: (a) => <OnTimeCell pct={a.onTimePct30d} /> },
  { key: 'collections', header: 'Collections · 30d', sortable: true, align: 'right', hideBelow: '2xl', cell: (a) => <span className="tnum">{count(a.collections30d)}</span> },
  { key: 'codeFailures', header: 'Code failures · 30d', sortable: true, align: 'right', hideBelow: '2xl', cell: (a) => <span className={cn('tnum', a.codeFailures30d ? 'font-medium text-critical-700' : 'text-ink-300')}>{a.codeFailures30d}</span> },
  { key: 'rejected', header: 'Rejected · 30d', align: 'right', hideBelow: '2xl', defaultHidden: true, cell: (a) => <span className="tnum">{pctText(a.rejectedRatePct30d, 1)}</span> },
  { key: 'pincodes', header: 'Coverage', hideBelow: '2xl', defaultHidden: true, cell: (a) => <span className="tnum text-caption text-ink-500" title={a.pincodes.join(', ')}>{a.pincodes.length ? `${a.pincodes.length} pincodes · ${a.labsServed} labs` : `${a.labsServed} labs`}</span> },
  { key: 'lastActiveAt', header: 'Last active', sortable: true, hideBelow: '2xl', cell: (a) => <When iso={a.lastActiveAt} /> },
  { key: 'status', header: 'Status', cell: (a) => <AgentStatusBadge status={a.status} /> },
]

interface Seed {
  nonce: number
  q: string
  page: number
  sort: { key: string; dir: SortDir }
  filters: Record<string, string>
}
const DEFAULT_SORT = { key: 'liveState', dir: 'asc' as SortDir }
type BulkAction = 'activate' | 'deactivate' | 'set_capacity'
const DONE_WORD: Record<BulkAction, string> = { activate: 'activated', deactivate: 'deactivated', set_capacity: 'updated' }

/** Labs → Field & delivery agents: the dispatch and workforce board for KDC+'s shared pool (sample collectors and medicine delivery agents). */
export function AgentsScreen() {
  const router = useRouter()
  const url = usePatientUrl()
  const [signal, reload] = useReloader()
  const stats = useResource(getAgentStats, String(signal))
  const [result, setResult] = useState<(AgentBulkResult & { action: BulkAction; names: Record<string, string> }) | null>(null)
  const canEdit = can('agents.edit')
  const canExport = can('agents.approve')

  const [seed, setSeed] = useState<Seed>(() => {
    const fromUrl = Object.fromEntries(FILTER_KEYS.map((k) => [k, url.get(k)]).filter(([, v]) => v)) as Record<string, string>
    const preset = VIEWS.find((v) => v.key === url.get('view'))
    const [sk, sd] = url.get('sort').split(':')
    return { nonce: 0, q: url.get('q'), page: Math.max(1, Number(url.get('page')) || 1), sort: sk && (sd === 'asc' || sd === 'desc') ? { key: sk, dir: sd } : DEFAULT_SORT, filters: Object.keys(fromUrl).length || !preset ? fromUrl : preset.filters }
  })
  const [current, setCurrent] = useState<Record<string, string>>(seed.filters)
  const view = viewOf(current)

  const onQueryChange = useCallback(
    (s: { q: string; page: number; filters: Record<string, string>; sort?: { key: string; dir: SortDir } }) => {
      setCurrent(s.filters)
      const v = viewOf(s.filters)
      const sort = s.sort && !(s.sort.key === DEFAULT_SORT.key && s.sort.dir === DEFAULT_SORT.dir) ? `${s.sort.key}:${s.sort.dir}` : null
      url.set({ q: s.q || null, page: s.page, sort, ...Object.fromEntries(FILTER_KEYS.map((k) => [k, s.filters[k] || null])), view: v && v !== 'all' ? v : null })
    },
    [url],
  )
  const pickView = (key: string) => {
    const preset = VIEWS.find((v) => v.key === key)!
    setSeed((s) => ({ nonce: s.nonce + 1, q: '', page: 1, sort: s.sort, filters: preset.filters }))
    setCurrent(preset.filters)
  }

  const runBulk = async (rows: FieldAgentRow[], action: BulkAction, clear: () => void, opts: { reason?: string; value?: number } = {}) => {
    const names = Object.fromEntries(rows.map((r) => [r.code, r.name]))
    const r = await act(() => bulkAgents(rows.map((x) => x.code), action, opts), (x) => `${count(x.done.length)} ${DONE_WORD[action]}${x.failed.length ? `, ${count(x.failed.length)} not` : ''}`)
    if (r.failed.length) setResult({ ...r, action, names })
    else clear()
    reload()
  }
  const plural = (n: number) => `${count(n)} agent${n === 1 ? '' : 's'}`
  const bulkActions = canEdit
    ? (rows: FieldAgentRow[], clear: () => void) => (
        <>
          <Button size="sm" variant="secondary" onClick={() => confirmAction({ title: `Activate ${plural(rows.length)}?`, description: 'They can be assigned again and use the agent app. Agents already active, or whose account is blocked, are skipped.', confirmLabel: 'Activate', onConfirm: () => runBulk(rows, 'activate', clear) })}>
            <Power />
            Activate
          </Button>
          <Button size="sm" variant="destructive-soft" onClick={() => confirmAction({ title: `Deactivate ${plural(rows.length)}?`, description: 'They get no new jobs and can’t use the agent app. Jobs already assigned stay with them until reassigned. Each one is checked and recorded in the audit log on its own.', confirmLabel: 'Deactivate', destructive: true, reason: { label: 'Reason', placeholder: 'e.g. Monsoon roster: off until Monday', validate: deactivateReason }, onConfirm: (reason) => runBulk(rows, 'deactivate', clear, { reason }) })}>
            <Power />
            Deactivate
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              openForm<{ value: number }>({
                title: `Set capacity for ${plural(rows.length)}`,
                description: 'Home collections each can take in a day. Utilisation and the Overloaded view use it.',
                fields: [{ name: 'value', label: 'Collections per day', type: 'number', required: true, min: 1, max: 40 }],
                initial: { value: 8 },
                submitLabel: 'Set capacity',
                onSubmit: (v) => runBulk(rows, 'set_capacity', clear, { value: Number(v.value) }),
              })
            }
          >
            <Gauge />
            Set capacity
          </Button>
        </>
      )
    : undefined

  const actions = (a: FieldAgentRow): RowAction[] => [
    { label: 'Open', icon: Eye, onSelect: () => router.push(`/labs/agents/${encodeURIComponent(a.code)}`) },
    ...(canEdit ? [{ label: 'Edit', icon: Pencil, onSelect: () => router.push(editAgentHref(a.code)) }] : []),
    ...(canEdit && a.cashInHand > 0 ? [{ label: 'Record cash deposit', icon: Banknote, onSelect: () => recordDeposit(a, a.cashInHand, reload) }] : []),
    { label: 'Copy agent ID', icon: Copy, onSelect: () => void navigator.clipboard?.writeText(a.code).then(() => toast.success(`Copied ${a.code}`), () => toast.error('Couldn’t copy')) },
    ...(canEdit && a.status !== 'blocked' ? [a.agentStatus === 'active' ? { label: 'Deactivate', icon: Power, destructive: true, onSelect: () => deactivateAgent(a, reload) } : { label: 'Activate', icon: Power, onSelect: () => activateAgent(a, reload) }] : []),
  ]

  const s = stats.data
  const progress = s && s.today.jobs ? Math.round((s.today.completed * 100) / s.today.jobs) : 0
  const tile = (key: string | null, node: React.ReactNode, label: string) =>
    key ? (
      <button key={label} type="button" onClick={() => pickView(key)} className={cn('min-w-0 rounded-tile text-left outline-none [&>*]:h-full focus-visible:ring-2 focus-visible:ring-brand-400', view === key && 'ring-2 ring-brand-300')} aria-label={`${label}. Show these agents`}>
        {node}
      </button>
    ) : (
      <div key={label} className="min-w-0 [&>*]:h-full">{node}</div>
    )

  return (
    <>
      <PageHeader
        title={AGENTS_TITLE}
        description="KDC+’s shared pool of home sample collectors and medicine delivery agents: who is out, how loaded they are, how they perform and the cash they hold. Mobiles are masked; revealing one is recorded."
        actions={
          <>
            <Button variant="secondary" asChild>
              <Link href="/labs"><ClipboardList />Lab operations</Link>
            </Button>
            {canEdit ? (
              <Button asChild>
                <Link href="/labs/agents/new"><UserPlus />Register agent</Link>
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6" aria-busy={stats.loading}>
        {stats.error ? (
          <p className="col-span-full rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">
            Couldn’t load the summary: {stats.error}{' '}
            <button type="button" className="underline" onClick={stats.reload}>Retry</button>
          </p>
        ) : !s ? (
          Array.from({ length: 6 }, (_, i) => <div key={i} className="h-[86px] animate-pulse rounded-tile bg-white shadow-tile" />)
        ) : (
          <>
            {tile('on_duty', <Kpi label="On duty now" value={<>{count(s.onDutyNow)}<span className="text-[15px] font-medium text-ink-400"> / {count(s.active)}</span></>} hint={`${s.liveStates.on_job} collecting · ${s.liveStates.on_the_way} on the way`} icon={Activity} />, 'On duty now')}
            {tile(
              null,
              <div className="rounded-tile bg-white px-4 py-3 shadow-tile">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-caption font-medium text-ink-500">Jobs today</span>
                  <CheckCircle2 className="size-4 shrink-0 text-ink-300" aria-hidden />
                </div>
                <div className="tnum mt-1 font-display text-[22px] leading-7 font-bold text-ink-900">
                  {count(s.today.completed)}
                  <span className="text-[15px] font-medium text-ink-400"> / {count(s.today.jobs)}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-50" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Jobs completed today">
                  <div className="h-full rounded-full bg-vital-500" style={{ width: `${progress}%` }} />
                </div>
                <div className="tnum mt-1 truncate text-caption text-ink-400">{s.today.utilisationPct === null ? 'No capacity' : `${s.today.utilisationPct}% of capacity`}</div>
              </div>,
              'Jobs today',
            )}
            {tile(null, <Kpi label="Unassigned in queue" value={count(s.today.unassigned)} hint={s.today.unassigned ? 'Open the queue →' : 'Queue clear'} tone={s.today.unassigned ? 'warn' : 'good'} href="/labs?queue=unassigned" icon={ClipboardList} />, 'Unassigned')}
            {tile('late', <Kpi label="On time today" value={pctText(s.today.onTimePct)} delta={s.today.onTimePct !== null && s.yesterday.onTimePct !== null ? s.today.onTimePct - s.yesterday.onTimePct : undefined} deltaLabel={s.today.onTimePct !== null && s.yesterday.onTimePct !== null ? 'vs yesterday' : undefined} hint={`30 days ${pctText(s.onTimePct30d)}`} tone={s.today.onTimePct !== null && s.today.onTimePct < ON_TIME_TARGET ? 'alert' : 'default'} icon={Timer} />, 'On time today')}
            {tile('cash', <Kpi label="Cash in hand" value={rupee(s.cashInHand)} hint={`${count(s.holdingCash)} agent${s.holdingCash === 1 ? '' : 's'} holding`} tone={s.cashInHand > CASH_WARN_TOTAL ? 'warn' : 'default'} icon={Banknote} />, 'Cash in hand')}
            {tile(null, <Kpi label="Code failures today" value={count(s.today.codeFailures)} hint={s.today.codeFailures ? 'Wrong collection codes' : 'None'} tone={s.today.codeFailures ? 'alert' : 'default'} icon={ShieldAlert} />, 'Code failures')}
          </>
        )}
      </div>

      <div role="tablist" aria-label="Saved views" className="scrollbar-thin mb-3 flex gap-1 overflow-x-auto rounded-card bg-white p-1 shadow-tile">
        {VIEWS.map((v) => {
          const active = v.key === view
          const n = !s || v.key === 'delivery' ? null : v.key === 'all' ? s.total : v.key === 'on_duty' ? s.onDutyNow : v.key === 'idle' ? s.liveStates.idle : v.key === 'overloaded' ? s.overloaded : v.key === 'cash' ? s.holdingCash : v.key === 'late' ? s.lowOnTime : null
          return (
            <button key={v.key} type="button" role="tab" aria-selected={active} title={v.hint} onClick={() => pickView(v.key)} className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-chip px-3 py-1.5 text-body-sm font-medium whitespace-nowrap transition-colors', active ? 'bg-linear-to-r from-brand-600 to-violet-600 text-white shadow-cta' : 'text-ink-600 hover:bg-ink-50')}>
              {v.key === 'all' ? <Users className="size-3.5" /> : v.key === 'delivery' ? <Bike className="size-3.5" /> : null}
              {v.label}
              {n !== null ? <span className={cn('tnum rounded-full px-1.5 text-micro leading-[18px] font-semibold', active ? 'bg-white/20 text-white' : (v.key === 'overloaded' || v.key === 'late') && n ? 'bg-caution-50 text-caution-700' : 'bg-ink-50 text-ink-500')}>{count(n)}</span> : null}
            </button>
          )
        })}
        {view === null ? <span className="inline-flex shrink-0 items-center px-3 text-caption text-ink-400">Custom filters</span> : null}
      </div>

      <DataTable
        key={seed.nonce}
        fetcher={listAgents}
        columns={columns}
        rowKey={(a) => a.code}
        filters={filters}
        searchPlaceholder="Search name, code, full mobile"
        onRowClick={(a) => router.push(`/labs/agents/${encodeURIComponent(a.code)}`)}
        actions={actions}
        bulkActions={bulkActions}
        reloadSignal={signal}
        defaultSort={seed.sort}
        initialFilters={seed.filters}
        initialSearch={seed.q}
        initialPage={seed.page}
        onQueryChange={onQueryChange}
        prefsKey="field-agents"
        filteredOf={s?.total}
        onExport={
          canExport
            ? async (params) => {
                const r = await exportAgents(params)
                toast.success(`Exported ${count(r.rows)} agent${r.rows === 1 ? '' : 's'} · recorded in the audit log`)
              }
            : undefined
        }
        exportLabel="Export"
        emptyTitle={view && view !== 'all' ? 'No agents in this view' : 'No field agents'}
        emptyBody={view === 'delivery' ? 'Give agents the Medicine delivery skill (Edit) so pharmacy orders can go out with KDC+ agents.' : canEdit ? 'Register agents so home collections can be assigned.' : undefined}
      />

      <Dialog open={Boolean(result)} onOpenChange={(o) => !o && setResult(null)}>
        {result ? (
          <DialogContent title="Bulk action results" description={`${count(result.done.length)} done, ${count(result.failed.length)} not changed`} className="max-w-md">
            <DialogBody>
              <ul className="space-y-1.5 pb-2 text-body-sm">
                {result.failed.map((f) => (
                  <li key={f.code} className="flex items-start gap-2">
                    <XCircle className="mt-0.5 size-4 shrink-0 text-critical-600" aria-hidden />
                    <span>
                      <span className="font-medium text-ink-800">{result.names[f.code] ?? f.code}</span> <span className="text-critical-700">{f.message}</span>
                    </span>
                  </li>
                ))}
                {result.done.map((c) => (
                  <li key={c} className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 text-vital-600" aria-hidden />
                    <span className="text-ink-700">{result.names[c] ?? c}</span>
                    <span className="text-ink-500">{DONE_WORD[result.action]}</span>
                  </li>
                ))}
              </ul>
            </DialogBody>
            <DialogFooter>
              <Button onClick={() => setResult(null)}>Done</Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  )
}
