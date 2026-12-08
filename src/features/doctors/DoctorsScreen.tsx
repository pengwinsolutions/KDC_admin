'use client'
import { useCallback, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { toast } from 'sonner'
import { AlertTriangle, ArrowRight, Ban, CalendarOff, CheckCircle2, ClipboardCheck, Copy, Eye, Percent, Pencil, RotateCcw, Send, ShieldCheck, Star, Stethoscope, UserPlus, XCircle } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader, StatTile } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { LIVE } from '@/lib/api/config'
import { count, rupee } from '@/lib/format'
import { opts, plainOpts } from '@/lib/options'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { bulkDoctors, exportDoctors, getDoctorStats, listDoctors } from '@/services/doctors.service'
import { CITIES, SPECIALTIES } from '@/services/reference.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { DoctorBulkAction, DoctorRow, PatientBulkResult, SortDir } from '@/types'
import { openDoctorOrReview, openNextApplication } from '../verification/next-application'
import { changeDoctorStatus, editHref, markOnLeave, suspendDoctor, validateReason } from './doctor-actions'
import { Commission, ContactCell, DoctorCell, DoctorStatusBadge, Duty, Fees, NextSlot, Rating, When, commissionLabel, pct, useDoctorUrl } from './shared'

const FILTER_KEYS = ['status', 'verificationStatus', 'specialty', 'city', 'duty', 'mode', 'ratingMin', 'ratingMax', 'feeMin', 'feeMax', 'joinedFrom', 'joinedTo', 'attention'] as const

/** Saved views: presets of filters, kept in the URL as ?view=. */
const VIEWS: { key: string; label: string; hint: string; filters: () => Record<string, string> }[] = [
  { key: 'all', label: 'All', hint: 'Every doctor, at every stage', filters: () => ({}) },
  { key: 'on_duty', label: 'On duty now', hint: 'Switched on and practising', filters: () => ({ duty: 'on_duty' }) },
  { key: 'awaiting', label: 'Awaiting verification', hint: 'Submitted, in review or documents requested', filters: () => ({ verificationStatus: 'awaiting' }) },
  { key: 'registering', label: 'Registering', hint: 'Signed up, application not submitted yet', filters: () => ({ verificationStatus: 'draft' }) },
  { key: 'on_leave', label: 'On leave', hint: 'On leave, or blocked for the whole of today', filters: () => ({ duty: 'on_leave' }) },
  { key: 'top', label: 'Top rated', hint: 'Rated 4.5 or more', filters: () => ({ ratingMin: '4.5' }) },
  { key: 'attention', label: 'Low rating', hint: 'Rated below 3.5, or no-shows rising (30 days ≥ 10% and above the 90-day rate)', filters: () => ({ attention: 'true' }) },
  { key: 'suspended', label: 'Suspended', hint: 'Out of the directory', filters: () => ({ status: 'suspended' }) },
]
const VIEW_ICON: Record<string, React.ComponentType<{ className?: string }>> = { awaiting: ClipboardCheck, top: Star, attention: AlertTriangle }

const same = (a: Record<string, string>, b: Record<string, string>) => {
  const clean = (o: Record<string, string>) => Object.entries(o).filter(([, v]) => v).sort(([x], [y]) => x.localeCompare(y))
  return JSON.stringify(clean(a)) === JSON.stringify(clean(b))
}
const viewOf = (filters: Record<string, string>) => VIEWS.find((v) => same(v.filters(), filters))?.key ?? null

/** Built on render: specialties come from the server in live mode. */
const filterDefs = (): FilterDef[] => [
  { key: 'status', label: 'Statuses', options: opts(['active', 'on_leave', 'suspended', 'inactive', 'applicant']) },
  { key: 'verificationStatus', label: 'Verification', options: [{ value: 'awaiting', label: 'Awaiting verification' }, ...opts(['approved', 'ready', 'submitted', 'in_review', 'docs_requested', 'rejected', 'draft'])] },
  { key: 'specialty', label: 'Specialties', options: plainOpts(SPECIALTIES.map((s) => s.name)) },
  { key: 'duty', label: 'Duty', options: [{ value: 'on_duty', label: 'On duty' }, { value: 'offline', label: 'Offline' }, { value: 'on_leave', label: 'On leave' }] },
  { key: 'city', label: 'Cities', options: plainOpts(CITIES.map((c) => c.city)), advanced: true },
  { key: 'mode', label: 'Offers', options: [{ value: 'video', label: 'Video' }, { value: 'clinic', label: 'In-clinic' }], advanced: true },
  // The sign-in account (the demo has none).
  ...(LIVE ? [{ key: 'accountStatus', label: 'Login account', options: [{ value: 'active', label: 'Active' }, { value: 'pending', label: 'Invite pending' }, { value: 'blocked', label: 'Blocked' }, { value: 'deactivated', label: 'Deactivated by the doctor' }], advanced: true }] : []),
  { key: 'ratingMin', label: 'Min rating', type: 'number', min: 0, max: 5, advanced: true, options: [] },
  { key: 'ratingMax', label: 'Max rating', type: 'number', min: 0, max: 5, advanced: true, options: [] },
  { key: 'feeMin', label: 'Min fee (₹)', type: 'number', min: 0, max: 20000, advanced: true, options: [] },
  { key: 'feeMax', label: 'Max fee (₹)', type: 'number', min: 0, max: 20000, advanced: true, options: [] },
  { key: 'joinedFrom', label: 'Joined from', type: 'date', advanced: true, options: [] },
  { key: 'joinedTo', label: 'Joined to', type: 'date', advanced: true, options: [] },
  { key: 'attention', label: 'Attention', options: [{ value: 'true', label: 'Low rating or rising no-shows' }], advanced: true },
]

const muted = <span className="text-ink-300">—</span>

function columns(finance: boolean): Column<DoctorRow>[] {
  return [
    { key: 'name', header: 'Doctor', sortable: true, hideable: false, cell: (d) => <DoctorCell d={d} />, csv: (d) => d.name },
    { key: 'contact', header: 'Contact', hideBelow: '2xl', cell: (d) => <ContactCell d={d} />, csv: (d) => d.mobile },
    { key: 'city', header: 'City', hideBelow: 'xl', defaultHidden: true, cell: (d) => d.city || muted, csv: (d) => d.city },
    { key: 'experience', header: 'Exp.', sortable: true, align: 'right', hideBelow: '2xl', cell: (d) => (d.experience === null ? muted : <span className="tnum whitespace-nowrap">{d.experience} yrs</span>), csv: (d) => d.experience ?? '' },
    {
      key: 'duty',
      header: 'Availability',
      cell: (d) => (
        <div className="min-w-0">
          <Duty duty={d.duty} />
          <div className="mt-0.5 text-caption">{d.status === 'applicant' ? <span className="text-ink-300">Not practising yet</span> : <NextSlot iso={d.nextSlotAt} duty={d.duty} />}</div>
        </div>
      ),
      csv: (d) => `${d.duty}${d.nextSlotAt ? ` · next ${d.nextSlotAt}` : ''}`,
    },
    { key: 'consults', header: 'Consults 30d', sortable: true, align: 'right', hideBelow: 'md', cell: (d) => <span className="tnum" title={`${count(d.consults)} all time`}>{count(d.consults30d)}</span>, csv: (d) => d.consults30d },
    { key: 'rating', header: 'Rating', sortable: true, hideBelow: 'md', cell: (d) => <Rating rating={d.rating} reviews={d.reviews} />, csv: (d) => d.rating },
    {
      key: 'noShowRate',
      header: 'No-show',
      sortable: true,
      align: 'right',
      hideBelow: 'xl',
      cell: (d) => {
        const rising = (d.noShowRate30d ?? 0) >= 10 && (d.noShowRate30d ?? 0) > (d.noShowRate90d ?? 0)
        return (
          <span className={cn('tnum whitespace-nowrap', rising ? 'font-medium text-critical-700' : 'text-ink-700')} title={`90 days: ${pct(d.noShowRate90d)} · 30 days: ${pct(d.noShowRate30d)} · cancellations 90 days: ${pct(d.cancellationRate90d)}`}>
            {pct(d.noShowRate90d)}
            {rising ? ' ↑' : ''}
          </span>
        )
      },
      csv: (d) => d.noShowRate90d ?? '',
    },
    { key: 'fee', header: 'Fees', sortable: true, hideBelow: '2xl', cell: (d) => <Fees fees={d.fees} />, csv: (d) => [d.fees.video, d.fees.clinic].map((f) => f ?? '-').join(' / ') },
    { key: 'commission', header: 'Commission', hideBelow: '2xl', cell: (d) => <Commission c={d.commission} />, csv: (d) => commissionLabel(d.commission) },
    ...(finance
      ? [{ key: 'earnings', header: 'Earnings 30d', sortable: true, align: 'right' as const, hideBelow: 'xl' as const, cell: (d: DoctorRow) => (d.earnings30d ? <span className="tnum whitespace-nowrap" title={`Gross ${rupee(d.earnings30d.gross)} · doctor’s share ${rupee(d.earnings30d.net)} · pending payout ${rupee(d.pendingPayout ?? 0)}`}>{rupee(d.earnings30d.net)}</span> : muted), csv: (d: DoctorRow) => d.earnings30d?.net ?? '' }]
      : []),
    { key: 'joinedAt', header: 'Joined', sortable: true, hideBelow: '2xl', defaultHidden: true, cell: (d) => <When iso={d.joinedAt} />, csv: (d) => d.joinedAt },
    { key: 'lastActiveAt', header: 'Last active', sortable: true, hideBelow: '2xl', defaultHidden: true, cell: (d) => <When iso={d.lastActiveAt} />, csv: (d) => d.lastActiveAt ?? '' },
    { key: 'status', header: 'Status', cell: (d) => <DoctorStatusBadge d={d} />, csv: (d) => d.status },
  ]
}

interface Seed {
  nonce: number
  q: string
  page: number
  sort: { key: string; dir: SortDir }
  filters: Record<string, string>
}

const DEFAULT_SORT = { key: 'consults', dir: 'desc' as SortDir }
const BULK_VERB: Record<DoctorBulkAction, string> = { suspend: 'suspended', reactivate: 'reactivated', set_commission: 'updated' }

export function DoctorsScreen() {
  const router = useRouter()
  const url = useDoctorUrl()
  const [signal, reload] = useReloader()
  const stats = useResource(getDoctorStats, String(signal))
  const [result, setResult] = useState<(PatientBulkResult & { action: DoctorBulkAction; names: Record<string, string> }) | null>(null)
  const canEdit = can('doctors.edit')
  const canExport = can('doctors.approve')
  const canCommission = can('commissions.edit')
  const finance = can('payouts.view')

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
    setSeed((s) => ({ nonce: s.nonce + 1, q: '', page: 1, sort: key === 'attention' ? { key: 'noShowRate', dir: 'desc' } : key === 'top' ? { key: 'rating', dir: 'desc' } : s.sort, filters: preset.filters() }))
    setCurrent(preset.filters())
  }

  const runBulk = async (rows: DoctorRow[], action: DoctorBulkAction, clear: () => void, opts: { reason?: string; pct?: number | null } = {}) => {
    const names = Object.fromEntries(rows.map((r) => [r.id, r.name]))
    const r = await act(
      () => bulkDoctors(rows.map((x) => x.id), action, opts),
      (x) => `${count(x.done.length)} ${BULK_VERB[action]}${x.failed.length ? `, ${count(x.failed.length)} not` : ''}`,
    )
    if (r.failed.length) setResult({ ...r, action, names })
    else clear()
    reload()
  }

  const n = (rows: DoctorRow[]) => `${count(rows.length)} doctor${rows.length === 1 ? '' : 's'}`
  const bulkActions = canEdit
    ? (rows: DoctorRow[], clear: () => void) => (
        <>
          <Button
            size="sm"
            variant="destructive-soft"
            onClick={() =>
              confirmAction({
                title: `Suspend ${n(rows)}?`,
                description: 'Each leaves the directory; their upcoming appointments are cancelled with full refunds. Doctors not yet verified are skipped. Each is checked and recorded in the audit log on its own.',
                confirmLabel: 'Suspend',
                destructive: true,
                reason: { label: 'Reason', placeholder: 'Why are these doctors being suspended?', validate: validateReason },
                onConfirm: (reason) => runBulk(rows, 'suspend', clear, { reason }),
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
                title: `Reactivate ${n(rows)}?`,
                description: 'Suspended and inactive doctors return to the directory and can take bookings again. Anyone else is skipped.',
                confirmLabel: 'Reactivate',
                onConfirm: () => runBulk(rows, 'reactivate', clear),
              })
            }
          >
            <RotateCcw />
            Reactivate
          </Button>
          {canCommission ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                openForm<{ pct: string }>({
                  title: `Set commission for ${n(rows)}`,
                  description: 'Applies to new bookings only. Leave empty to remove the override and use the default (or a commission rule). Each change is audited.',
                  fields: [
                    {
                      name: 'pct',
                      label: 'Commission override (%)',
                      placeholder: 'Empty = default',
                      validate: (v) => {
                        const s = String(v ?? '').trim()
                        if (!s) return undefined
                        const x = Number(s)
                        return Number.isFinite(x) && x >= 0 && x <= 100 && /^\d+(\.\d{1,2})?$/.test(s) ? undefined : 'A number from 0 to 100, up to 2 decimals.'
                      },
                    },
                  ],
                  submitLabel: 'Apply',
                  onSubmit: (v) => runBulk(rows, 'set_commission', clear, { pct: String(v.pct ?? '').trim() ? Number(v.pct) : null }),
                })
              }
            >
              <Percent />
              Set commission
            </Button>
          ) : null}
        </>
      )
    : undefined

  const copy = (text: string) =>
    void navigator.clipboard?.writeText(text).then(
      () => toast.success(`Copied ${text}`),
      () => toast.error('Couldn’t copy'),
    )

  const statusActions = (d: DoctorRow): RowAction[] => {
    const out: RowAction[] = []
    if (d.status === 'on_leave') out.push({ label: 'Mark active', icon: RotateCcw, onSelect: () => void changeDoctorStatus(d, 'active', reload) })
    else if (d.status === 'active') out.push({ label: 'Mark on leave', icon: CalendarOff, onSelect: () => confirmAction(markOnLeave(d, reload)) })
    if (d.status === 'suspended' || d.status === 'inactive') out.push({ label: 'Reactivate', icon: RotateCcw, onSelect: () => void changeDoctorStatus(d, 'active', reload) })
    if (d.status !== 'suspended') out.push({ label: 'Suspend', icon: Ban, destructive: true, onSelect: () => confirmAction(suspendDoctor(d, reload)) })
    return out
  }

  const actions = (d: DoctorRow): RowAction[] => {
    const practising = d.status !== 'applicant'
    return [
      { label: 'View profile', icon: Eye, onSelect: () => router.push(`/doctors/${d.id}`) },
      ...(canEdit ? [{ label: 'Edit details', icon: Pencil, onSelect: () => router.push(editHref(d)) }] : []),
      { label: 'Copy doctor ID', icon: Copy, onSelect: () => copy(d.code) },
      ...(!practising ? [{ label: 'Open in verification queue', icon: ShieldCheck, onSelect: () => router.push(`/doctors/${d.id}?tab=verification`) }] : []),
      ...(canEdit && practising ? statusActions(d) : []),
    ]
  }

  const s = stats.data
  const delta = s ? s.newThisMonth - s.newLastMonth : 0
  const queue = s ? s.awaitingVerification + s.readyForDecision : 0
  const tiles = s
    ? [
        { key: 'all', label: 'Doctors', value: count(s.total), hint: `${count(s.active)} practising · ${delta >= 0 ? '+' : '−'}${count(Math.abs(delta))} vs last mo.`, icon: Stethoscope, alert: false },
        { key: 'on_duty', label: 'On duty now', value: count(s.onDutyNow), hint: s.active ? `${Math.round((s.onDutyNow / s.active) * 100)}% of practising` : 'No one practising', icon: CheckCircle2, alert: false },
        { key: 'awaiting', label: 'Awaiting verification', value: count(s.awaitingVerification), hint: s.readyForDecision ? `${count(s.readyForDecision)} ready for a decision` : 'In the queue', icon: ClipboardCheck, alert: s.awaitingVerification > 0 },
        { key: 'on_leave', label: 'On leave', value: count(s.onLeave), hint: s.suspended ? `${count(s.suspended)} suspended` : 'Today', icon: CalendarOff, alert: false },
        { key: 'top', label: 'Average rating', value: s.avgRating === null ? '—' : s.avgRating.toFixed(2), hint: `${count(s.reviews)} reviews`, icon: Star, alert: false },
        { key: null, label: 'Consults today', value: count(s.consultsToday), hint: `${count(s.completedToday)} completed`, icon: UserPlus, alert: false },
      ]
    : []

  return (
    <>
      <PageHeader
        title="Doctors"
        description="Every doctor on KDC+: duty, availability, performance and money at a glance. Contact details are masked; revealing them is recorded."
        actions={
          <>
            <Button variant="secondary" asChild>
              <Link href="/doctors/verification">
                <ShieldCheck />
                Verification queue
                {queue ? <span className="tnum ml-1 rounded-full bg-caution-100 px-1.5 text-caption font-semibold text-caution-800">{count(queue)}</span> : null}
              </Link>
            </Button>
            {canEdit ? (
              <Button onClick={() => router.push('/doctors/new')}>
                <Send />
                Invite doctor
              </Button>
            ) : null}
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6" aria-busy={stats.loading}>
        {stats.error ? (
          <p className="col-span-full rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">
            Couldn’t load the summary: {stats.error}{' '}
            <button type="button" className="underline" onClick={stats.reload}>Retry</button>
          </p>
        ) : !s ? (
          Array.from({ length: 6 }, (_, i) => <div key={i} className="h-[100px] animate-pulse rounded-tile bg-white shadow-tile" />)
        ) : (
          tiles.map((t) =>
            t.key ? (
              <button key={t.label} type="button" onClick={() => pickView(t.key!)} className={cn('rounded-tile text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-400', view === t.key && t.key !== 'all' && 'ring-2 ring-brand-300')} aria-label={`${t.label}: ${t.value}. Show these doctors`}>
                <StatTile label={t.label} value={t.value} hint={t.hint} icon={t.icon} alert={t.alert} />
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
          const Icon = VIEW_ICON[v.key]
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
              {Icon ? <Icon className="size-3.5" /> : null}
              {v.label}
              {v.key === 'awaiting' && s?.awaitingVerification ? <span className={cn('tnum rounded-full px-1.5 text-caption', active ? 'bg-white/20' : 'bg-caution-100 text-caution-800')}>{count(s.awaitingVerification)}</span> : null}
            </button>
          )
        })}
        {view === null ? <span className="inline-flex shrink-0 items-center px-3 text-caption text-ink-400">Custom filters</span> : null}
      </div>
      {view === 'awaiting' ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-tile bg-caution-50 px-4 py-3 text-body-sm text-caution-800">
          <span className="flex items-center gap-2">
            <ClipboardCheck className="size-4" />
            Click a doctor to open their step-by-step review: documents, qualifications, council register, practice, decision.
          </span>
          <span className="flex flex-wrap items-center gap-2">
            <Link href="/doctors/verification" className="font-medium underline">Open the queue</Link>
            {can('verification.view') ? <Button size="sm" onClick={() => void openNextApplication(router)}>Start reviewing<ArrowRight /></Button> : null}
          </span>
        </div>
      ) : null}

      <DataTable
        key={seed.nonce}
        fetcher={listDoctors}
        columns={columns(finance)}
        rowKey={(d) => d.id}
        filters={filterDefs()}
        searchPlaceholder="Search name, code, registration, mobile, email, hospital"
        // An applicant in review opens straight at their step-by-step review.
        onRowClick={(d) => (can('verification.view') ? void openDoctorOrReview(router, d) : router.push(`/doctors/${d.id}`))}
        actions={actions}
        bulkActions={bulkActions}
        reloadSignal={signal}
        defaultSort={seed.sort}
        initialFilters={seed.filters}
        initialSearch={seed.q}
        initialPage={seed.page}
        onQueryChange={onQueryChange}
        prefsKey="doctors"
        filteredOf={s?.total}
        onExport={
          canExport
            ? async (params) => {
                const r = await exportDoctors(params)
                toast.success(`Exported ${count(r.rows)} doctor${r.rows === 1 ? '' : 's'} · recorded in the audit log`)
              }
            : undefined
        }
        exportLabel="Export"
        emptyTitle="No doctors match"
        emptyBody="Try another view, or invite a doctor to start their application."
      />

      <Dialog open={Boolean(result)} onOpenChange={(o) => !o && setResult(null)}>
        {result ? (
          <DialogContent title="Bulk action results" description={`${count(result.done.length)} ${BULK_VERB[result.action]}, ${count(result.failed.length)} not changed`} className="max-w-md">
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
                    <span className="text-ink-500">{BULK_VERB[result.action]}</span>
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
