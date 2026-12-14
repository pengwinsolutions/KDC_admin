'use client'
import { useCallback, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Ban, Bell, CheckCircle2, Copy, Crown, Eye, Moon, Pencil, Plus, RotateCcw, UserPlus, Users, XCircle } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader, StatTile, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { LIVE } from '@/lib/api/config'
import { count, date, rupee } from '@/lib/format'
import { opts, plainOpts } from '@/lib/options'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { bulkPatients, exportPatients, getPatientStats, listPatients } from '@/services/patients.service'
import { CITIES } from '@/services/reference.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { Patient, PatientBulkResult, SortDir } from '@/types'
import { editHref, reactivatePatient, sendPatientNotification, suspendPatient } from './patient-actions'
import { ContactCell, PatientCell, When, isoDay, monthStart, usePatientUrl } from './shared'

const FILTER_KEYS = ['status', 'gender', 'city', 'membership', 'registeredFrom', 'registeredTo', 'ageMin', 'ageMax', 'lastActiveBefore'] as const

/** Saved views: presets of filters, kept in the URL as ?view=. */
const VIEWS: { key: string; label: string; hint: string; filters: () => Record<string, string> }[] = [
  { key: 'all', label: 'All', hint: 'Every registered patient', filters: () => ({}) },
  { key: 'new', label: 'New this month', hint: 'Registered since the 1st', filters: () => ({ registeredFrom: monthStart() }) },
  { key: 'members', label: 'Subscribers', hint: 'Active KDC+ Plus subscription', filters: () => ({ membership: 'member' }) },
  { key: 'dormant', label: 'Dormant', hint: 'No activity for 90+ days', filters: () => ({ lastActiveBefore: isoDay(-90) }) },
  { key: 'suspended', label: 'Suspended', hint: 'Blocked and signed out', filters: () => ({ status: 'suspended' }) },
]

const same = (a: Record<string, string>, b: Record<string, string>) => {
  const clean = (o: Record<string, string>) => Object.entries(o).filter(([, v]) => v).sort(([x], [y]) => x.localeCompare(y))
  return JSON.stringify(clean(a)) === JSON.stringify(clean(b))
}
const viewOf = (filters: Record<string, string>) => VIEWS.find((v) => same(v.filters(), filters))?.key ?? null

const filters: FilterDef[] = [
  { key: 'status', label: 'Statuses', options: opts(['active', 'inactive', 'suspended']) },
  { key: 'gender', label: 'Genders', options: plainOpts(['Male', 'Female']) },
  // Live patients carry the city only; the demo also files some under Hyderabad localities.
  { key: 'city', label: 'Cities', options: plainOpts(LIVE ? CITIES.map((c) => c.city) : [...CITIES.map((c) => c.city), 'Secunderabad', 'Kompally', 'Madhapur', 'Gachibowli', 'Banjara Hills', 'Kukatpally']) },
  { key: 'membership', label: 'Subscriptions', options: [{ value: 'member', label: 'KDC+ Plus subscriber' }, { value: 'none', label: 'Not a subscriber' }] },
  { key: 'registeredFrom', label: 'Registered from', type: 'date', advanced: true, options: [] },
  { key: 'registeredTo', label: 'Registered to', type: 'date', advanced: true, options: [] },
  { key: 'ageMin', label: 'Min age', type: 'number', min: 0, max: 130, advanced: true, options: [] },
  { key: 'ageMax', label: 'Max age', type: 'number', min: 0, max: 130, advanced: true, options: [] },
  { key: 'lastActiveBefore', label: 'No activity since', type: 'date', advanced: true, options: [] },
]

const columns: Column<Patient>[] = [
  { key: 'name', header: 'Patient', sortable: true, hideable: false, cell: (p) => <PatientCell p={p} /> },
  { key: 'contact', header: 'Contact', hideBelow: 'md', cell: (p) => <ContactCell p={p} /> },
  { key: 'city', header: 'City', sortable: true, hideBelow: 'md', cell: (p) => p.city || <span className="text-ink-300">—</span> },
  { key: 'age', header: 'Age · Gender', sortable: true, hideBelow: '2xl', cell: (p) => <span className="tnum whitespace-nowrap">{p.age || '—'} · {p.gender ? p.gender.charAt(0) : '—'}</span> },
  { key: 'consults', header: 'Consults', sortable: true, align: 'right', hideBelow: 'md', cell: (p) => count(p.consults) },
  { key: 'lifetimeValue', header: 'Lifetime value', sortable: true, align: 'right', hideBelow: 'lg', cell: (p) => <span className="whitespace-nowrap">{rupee(p.lifetimeValue ?? 0)}</span> },
  { key: 'membership', header: 'Plan', hideBelow: 'lg', cell: (p) => (p.isMember ? <span title="KDC+ Plus subscriber"><StatusBadge label={p.memberPlan ?? 'KDC+ Plus'} tone="gold" /></span> : <span className="text-ink-300">—</span>) },
  { key: 'registeredAt', header: 'Registered', sortable: true, hideBelow: '2xl', cell: (p) => <span className="tnum whitespace-nowrap">{date(p.registeredAt)}</span> },
  { key: 'lastActiveAt', header: 'Last activity', sortable: true, cell: (p) => <When iso={p.lastActivityAt ?? null} /> },
  {
    key: 'status',
    header: 'Status',
    cell: (p) => (
      <span title={p.status === 'suspended' && p.suspendReason ? `Suspended: ${p.suspendReason}` : undefined}>
        <StatusBadge status={p.status} />
      </span>
    ),
  },
]

/** The table's starting state, from the URL or from a saved view. */
interface Seed {
  nonce: number
  q: string
  page: number
  sort: { key: string; dir: SortDir }
  filters: Record<string, string>
}

const DEFAULT_SORT = { key: 'lastActiveAt', dir: 'desc' as SortDir }

export function PatientsScreen() {
  const router = useRouter()
  const url = usePatientUrl()
  const [signal, reload] = useReloader()
  const stats = useResource(getPatientStats, String(signal))
  const [result, setResult] = useState<(PatientBulkResult & { action: 'suspend' | 'reactivate'; names: Record<string, string> }) | null>(null)
  const canEdit = can('patients.edit')
  const canExport = can('patients.approve')

  const [seed, setSeed] = useState<Seed>(() => {
    const fromUrl = Object.fromEntries(FILTER_KEYS.map((k) => [k, url.get(k)]).filter(([, v]) => v)) as Record<string, string>
    const preset = VIEWS.find((v) => v.key === url.get('view'))
    const [sk, sd] = url.get('sort').split(':')
    return {
      nonce: 0,
      q: url.get('q'),
      page: Math.max(1, Number(url.get('page')) || 1),
      sort: sk && (sd === 'asc' || sd === 'desc') ? { key: sk, dir: sd } : DEFAULT_SORT,
      filters: Object.keys(fromUrl).length || !preset ? fromUrl : preset.filters(),
    }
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
    setSeed((s) => ({ nonce: s.nonce + 1, q: '', page: 1, sort: s.sort, filters: preset.filters() }))
    setCurrent(preset.filters())
  }

  const changed = () => {
    reload()
  }

  const runBulk = async (rows: Patient[], action: 'suspend' | 'reactivate', clear: () => void, reason?: string) => {
    const names = Object.fromEntries(rows.map((r) => [r.id, r.name]))
    const verb = action === 'suspend' ? 'suspended' : 'reactivated'
    const r = await act(
      () => bulkPatients(rows.map((x) => x.id), action, reason),
      (x) => `${count(x.done.length)} ${verb}${x.failed.length ? `, ${count(x.failed.length)} not` : ''}`,
    )
    if (r.failed.length) setResult({ ...r, action, names })
    else clear()
    changed()
  }

  const bulkActions = canEdit
    ? (rows: Patient[], clear: () => void) => (
        <>
          <Button
            size="sm"
            variant="destructive-soft"
            onClick={() =>
              confirmAction({
                title: `Suspend ${count(rows.length)} patient${rows.length === 1 ? '' : 's'}?`,
                description: 'Each account is signed out on every device and can’t book or order until reactivated. Their upcoming appointments, open lab bookings and medicine orders not yet out for delivery are cancelled with a full refund. Each one is checked and recorded in the audit log on its own.',
                confirmLabel: 'Suspend',
                destructive: true,
                reason: { label: 'Reason', placeholder: 'Why are these accounts being suspended?' },
                onConfirm: (reason) => runBulk(rows, 'suspend', clear, reason),
              })
            }
          >
            <Ban />
            Suspend
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              confirmAction({
                title: `Reactivate ${count(rows.length)} patient${rows.length === 1 ? '' : 's'}?`,
                description: 'They can sign in again. Accounts that aren’t suspended are skipped.',
                confirmLabel: 'Reactivate',
                onConfirm: () => runBulk(rows, 'reactivate', clear),
              })
            }
          >
            <RotateCcw />
            Reactivate
          </Button>
        </>
      )
    : undefined

  const actions = (p: Patient): RowAction[] => [
    { label: 'View profile', icon: Eye, onSelect: () => router.push(`/patients/${p.id}`) },
    ...(canEdit ? [{ label: 'Edit details', icon: Pencil, onSelect: () => router.push(editHref(p)) }] : []),
    {
      label: 'Copy patient ID',
      icon: Copy,
      onSelect: () => {
        void navigator.clipboard?.writeText(p.code ?? p.id).then(
          () => toast.success(`Copied ${p.code ?? p.id}`),
          () => toast.error('Couldn’t copy'),
        )
      },
    },
    // Messaging one patient isn't on the server yet: demo only.
    ...(can('patients.edit') ? [{ label: 'Send a message', icon: Bell, onSelect: () => openForm(sendPatientNotification(p)) }] : []),
    ...(canEdit
      ? [
          p.status === 'suspended'
            ? { label: 'Reactivate', icon: RotateCcw, onSelect: () => reactivatePatient(p, changed) }
            : { label: 'Suspend', icon: Ban, destructive: true, onSelect: () => confirmAction(suspendPatient(p, changed)) },
        ]
      : []),
  ]

  const s = stats.data
  const delta = s ? s.newThisMonth - s.newLastMonth : 0
  const pct = (n: number) => (s?.total ? `${Math.round((n / s.total) * 100)}% of all` : '')
  const tiles = s
    ? [
        { key: 'all', label: 'Total patients', value: count(s.total), hint: 'Registered accounts', icon: Users, gold: false, alert: false },
        { key: 'new', label: 'New this month', value: count(s.newThisMonth), hint: `${delta >= 0 ? '+' : '−'}${count(Math.abs(delta))} vs last month (${count(s.newLastMonth)})`, icon: UserPlus, gold: false, alert: false },
        { key: null, label: 'Active (30 days)', value: count(s.active30d), hint: pct(s.active30d), icon: CheckCircle2, gold: false, alert: false },
        { key: 'members', label: 'KDC+ Plus subscribers', value: count(s.members), hint: pct(s.members), icon: Crown, gold: true, alert: false },
        { key: 'suspended', label: 'Suspended', value: count(s.suspended), hint: s.suspended ? 'Can’t sign in' : 'None', icon: Ban, gold: false, alert: s.suspended > 0 },
      ]
    : []

  return (
    <>
      <PageHeader
        title="Patients"
        description="Every registered patient on KDC+. Contact details are masked; revealing them is recorded."
        actions={canEdit ? <Button onClick={() => router.push('/patients/new')}><Plus />Add patient</Button> : undefined}
      />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5" aria-busy={stats.loading}>
        {stats.error ? (
          <p className="col-span-full rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">
            Couldn’t load the summary: {stats.error}{' '}
            <button type="button" className="underline" onClick={stats.reload}>Retry</button>
          </p>
        ) : !s ? (
          Array.from({ length: 5 }, (_, i) => <div key={i} className="h-[100px] animate-pulse rounded-tile bg-white shadow-tile" />)
        ) : (
          tiles.map((t) =>
            t.key ? (
              <button key={t.label} type="button" onClick={() => pickView(t.key!)} className={cn('rounded-tile text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-400', view === t.key && t.key !== 'all' && 'ring-2 ring-brand-300')} aria-label={`${t.label}: ${t.value}. Show these patients`}>
                <StatTile label={t.label} value={t.value} hint={t.hint} icon={t.icon} gold={t.gold} alert={t.alert} />
              </button>
            ) : (
              <StatTile key={t.label} label={t.label} value={t.value} hint={t.hint} icon={t.icon} />
            ),
          )
        )}
      </div>

      <div role="tablist" aria-label="Saved views" className="scrollbar-thin mb-3 flex gap-1 overflow-x-auto rounded-card bg-white p-1 shadow-tile">
        {VIEWS.map((v) => {
          const active = v.key === view
          return (
            <button
              key={v.key}
              type="button"
              role="tab"
              aria-selected={active}
              title={v.hint}
              onClick={() => pickView(v.key)}
              className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-chip px-3 py-1.5 text-body-sm font-medium whitespace-nowrap transition-colors', active ? 'bg-linear-to-r from-brand-600 to-violet-600 text-white shadow-cta' : 'text-ink-600 hover:bg-ink-50')}
            >
              {v.key === 'dormant' ? <Moon className="size-3.5" /> : v.key === 'members' ? <Crown className="size-3.5" /> : null}
              {v.label}
            </button>
          )
        })}
        {view === null ? <span className="inline-flex shrink-0 items-center px-3 text-caption text-ink-400">Custom filters</span> : null}
      </div>

      <DataTable
        key={seed.nonce}
        fetcher={listPatients}
        columns={columns}
        rowKey={(p) => p.id}
        filters={filters}
        searchPlaceholder="Search name, code, mobile, email"
        onRowClick={(p) => router.push(`/patients/${p.id}`)}
        actions={actions}
        bulkActions={bulkActions}
        reloadSignal={signal}
        defaultSort={seed.sort}
        initialFilters={seed.filters}
        initialSearch={seed.q}
        initialPage={seed.page}
        onQueryChange={onQueryChange}
        prefsKey="patients"
        filteredOf={s?.total}
        onExport={
          canExport
            ? async (params) => {
                const r = await exportPatients(params)
                toast.success(`Exported ${count(r.rows)} patient${r.rows === 1 ? '' : 's'} · recorded in the audit log`)
              }
            : undefined
        }
        exportLabel="Export"
        emptyTitle="No patients yet"
        emptyBody="Patients appear here after they sign up in the app, or when you add one."
      />

      <Dialog open={Boolean(result)} onOpenChange={(o) => !o && setResult(null)}>
        {result ? (
          <DialogContent title={result.action === 'suspend' ? 'Bulk suspend results' : 'Bulk reactivate results'} description={`${count(result.done.length)} done, ${count(result.failed.length)} not changed`} className="max-w-md">
            <DialogBody>
              <ul className="space-y-1.5 pb-2 text-body-sm">
                {result.failed.map((f) => (
                  <li key={f.id} className="flex items-start gap-2">
                    <XCircle className="mt-0.5 size-4 shrink-0 text-critical-600" aria-hidden />
                    <span>
                      <span className="font-medium text-ink-800">{result.names[f.id] ?? f.id}</span> <span className="text-critical-700">{f.message}</span>
                    </span>
                  </li>
                ))}
                {result.done.map((id) => (
                  <li key={id} className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 text-vital-600" aria-hidden />
                    <span className="text-ink-700">{result.names[id] ?? id}</span>
                    <span className="text-ink-500">{result.action === 'suspend' ? 'suspended' : 'reactivated'}</span>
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
