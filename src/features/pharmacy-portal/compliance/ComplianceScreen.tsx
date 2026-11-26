'use client'
import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import { BadgeCheck, CalendarClock, Clock3, Eye, FileWarning, History, Plus, RefreshCw, ShieldAlert, ShieldCheck, Upload, UserRound } from 'lucide-react'
import { ErrorState, PageHeader, Panel, StatusBadge, type Tone } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { count, date, dateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { documentContent, getCompliance, listDocuments, DOCUMENT_LABEL, type ComplianceDocument, type ComplianceState, type ComplianceSummary } from '@/services/portal/compliance'
import { Kpi, KpiStrip } from '../../kdc-store/ui'
import { Callout, openFile, sizeText, useCan } from '../settings/shared'
import { reloadStoreStatus } from '../settings/store-status'
import { DocumentDialog, type DocumentIntent } from './DocumentDialog'

const STATE_TONE: Record<ComplianceState, Tone> = { missing: 'neutral', pending: 'pending', rejected: 'danger', verified: 'success', expiring: 'pending', expired: 'danger' }

/** The chip's words: Missing, Waiting for KDC+, Rejected, Verified, Expires in N days, Expired. */
function stateLabel(state: ComplianceState, d: ComplianceDocument | null) {
  if (state === 'missing') return 'Missing'
  if (state === 'pending') return 'Waiting for KDC+'
  if (state === 'rejected') return 'Rejected'
  if (state === 'expired') return 'Expired'
  if (state === 'expiring') return d?.expiry ? (d.expiry.daysLeft <= 0 ? 'Expires today' : `Expires in ${d.expiry.daysLeft} day${d.expiry.daysLeft === 1 ? '' : 's'}`) : 'Expiring'
  return 'Verified'
}

/** Expiry warning stage: 30, 7 or 1 days (the server's notices), or expired. */
const stageOf = (days: number) => (days < 0 ? 'expired' : days <= 1 ? '1' : days <= 7 ? '7' : days <= 30 ? '30' : null)

const DOC_STATUS: Record<ComplianceDocument['status'], { label: string; tone: Tone }> = { pending: { label: 'Waiting for KDC+', tone: 'pending' }, verified: { label: 'Verified', tone: 'success' }, rejected: { label: 'Rejected', tone: 'danger' } }

/** Licences and registrations (compliance.view); upload and replace with compliance.edit. KDC+ verifies them. */
export function ComplianceScreen() {
  const can = useCan()
  const canEdit = can('compliance.edit')
  const [history, setHistory] = useState(false)
  const [intent, setIntent] = useState<DocumentIntent | null>(null)
  const [tick, setTick] = useState(0)
  const summary = useResource(getCompliance, String(tick))
  const fetchDocs = useCallback(() => listDocuments({ history }), [history])
  const docs = useResource(fetchDocs, `${history}#${tick}`)
  const reload = () => {
    setTick((t) => t + 1)
    reloadStoreStatus()
  }

  if (summary.error) return <ErrorState message={summary.error} onRetry={summary.reload} />
  const s = summary.data
  const items = s ? [...s.requirements.map((r) => ({ ...r, key: r.type, who: null as string | null, staffId: undefined as number | undefined })), ...s.pharmacists.map((p) => ({ type: 'pharmacist_registration' as const, label: 'Pharmacist registration', state: p.state, document: p.document, key: `reg-${p.staffId}`, who: p.name, staffId: p.staffId }))] : []
  const counts = { verified: items.filter((i) => i.state === 'verified').length, pending: items.filter((i) => i.state === 'pending').length, attention: items.filter((i) => ['missing', 'rejected', 'expired'].includes(i.state)).length, expiring: items.filter((i) => i.state === 'expiring').length }
  const current = (docs.data ?? []).filter((d) => d.current)
  const replaced = (docs.data ?? []).filter((d) => !d.current)
  const warnings = current.filter((d) => d.status === 'verified' && d.expiry && stageOf(d.expiry.daysLeft)).sort((a, b) => a.expiry!.daysLeft - b.expiry!.daysLeft)
  const open = (d: ComplianceDocument) => void openFile(() => documentContent(d.id), d.file?.name ?? `document-${d.id}`).catch((e) => toast.error(errorText(e)))

  return (
    <>
      <PageHeader
        title="Compliance"
        description="Your drug licences, GST certificate and pharmacists’ registrations. KDC+ verifies every document; an expired drug licence stops new orders."
        actions={canEdit ? <Button onClick={() => setIntent({ mode: 'upload' })}><Plus />Upload document</Button> : undefined}
      />
      {s?.complianceHold ? (
        <Callout
          tone="danger"
          icon={ShieldAlert}
          className="mb-4"
          title={`New orders are paused: your drug licence expired${s.dlValidUntil ? ` on ${date(s.dlValidUntil)}` : ''}`}
          action={canEdit ? <Button size="sm" variant="destructive" onClick={() => setIntent({ mode: 'upload', type: 'drug_licence_20b' })}><Upload />Upload the renewal</Button> : undefined}
        >
          KDC+ won’t assign your store new orders until the renewed 20B / 21B licence is uploaded and verified. Orders you already have aren’t affected.
        </Callout>
      ) : null}
      {warnings.length ? (
        <div className="mb-4 space-y-2">
          {warnings.map((d) => {
            const days = d.expiry!.daysLeft
            const stage = stageOf(days)
            return (
              <Callout
                key={d.id}
                tone={stage === '30' ? 'warn' : 'danger'}
                icon={CalendarClock}
                title={`${d.label || DOCUMENT_LABEL[d.type]}${d.staff?.name ? ` (${d.staff.name})` : ''} ${days < 0 ? 'has expired' : days === 0 ? 'expires today' : `expires in ${days} day${days === 1 ? '' : 's'}`}`}
                action={canEdit && !d.replacedBy ? <Button size="sm" variant="secondary" onClick={() => setIntent({ mode: 'replace', document: d })}><RefreshCw />Upload renewal</Button> : d.replacedBy ? <StatusBadge label="Renewal waiting for KDC+" tone="pending" /> : undefined}
              >
                Valid until {date(d.validUntil)}.{d.type.startsWith('drug_licence') ? ' When it expires, KDC+ stops assigning new orders until the renewal is verified.' : ' Upload the renewed copy so KDC+ can verify it in time.'}
              </Callout>
            )
          })}
        </div>
      ) : null}
      <KpiStrip cols={4} loading={!s}>
        <Kpi label="Verified" icon={ShieldCheck} tone={counts.verified === items.length && items.length ? 'good' : 'default'} value={s ? `${counts.verified} / ${items.length}` : '—'} hint="Documents in force" />
        <Kpi label="Waiting for KDC+" icon={Clock3} value={s ? count(s.pendingReview) : '—'} hint="Uploaded, not reviewed yet" />
        <Kpi label="Need attention" icon={FileWarning} tone={counts.attention ? 'alert' : 'default'} value={count(counts.attention)} hint="Missing, rejected or expired" />
        <Kpi label="Expiring ≤ 30 days" icon={CalendarClock} tone={counts.expiring ? 'warn' : 'default'} value={count(counts.expiring)} hint={s?.dlValidUntil ? `Drug licence till ${date(s.dlValidUntil)}` : undefined} />
      </KpiStrip>

      <Panel title="Checklist" description="What KDC+ needs on file for your store to take orders." flush className="mb-4">
        {!s ? (
          <div className="space-y-2 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
        ) : (
          <ul className="divide-y divide-ink-50">
            {items.map((i) => (
              <ChecklistRow
                key={i.key}
                label={i.label}
                who={i.who}
                state={i.state}
                document={i.document}
                canEdit={canEdit}
                onUpload={() => setIntent(i.document && i.state !== 'missing' && !i.document.replacedBy ? { mode: 'replace', document: i.document } : { mode: 'upload', type: i.type, staffId: i.staffId })}
                onView={i.document?.file ? () => open(i.document!) : undefined}
              />
            ))}
            {s.pharmacists.length === 0 ? (
              <li className="flex items-center gap-3 px-5 py-3 text-body-sm text-ink-500">
                <UserRound className="size-5 shrink-0 text-ink-300" />
                No pharmacists on your team yet. Set a staff member’s designation to Pharmacist in Staff to add their registration here.
              </li>
            ) : null}
          </ul>
        )}
      </Panel>

      <Panel
        title="Documents"
        description={history ? 'Every copy, including replaced ones.' : 'The copies on file now.'}
        actions={
          <label className="flex items-center gap-2 text-caption text-ink-500">
            <Switch checked={history} onCheckedChange={setHistory} aria-label="Show replaced copies" />
            <History className="size-3.5" />
            Show history
          </label>
        }
      >
        {docs.error ? (
          <ErrorState message={docs.error} onRetry={docs.reload} />
        ) : !docs.data ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-44 w-full" />)}</div>
        ) : !current.length ? (
          <p className="py-6 text-center text-body-sm text-ink-400">No documents uploaded yet.{canEdit ? ' Start with your drug licences (20B and 21B).' : ''}</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {current.map((d) => (
              <DocumentCard key={d.id} d={d} canEdit={canEdit} onView={() => open(d)} onReplace={() => setIntent({ mode: 'replace', document: d })} />
            ))}
          </div>
        )}
        {history && replaced.length ? (
          <div className="mt-5">
            <h3 className="mb-2 text-micro font-semibold tracking-wide text-ink-400 uppercase">Replaced copies</h3>
            <SimpleTable
              rows={replaced}
              rowKey={(d) => String(d.id)}
              caption="Replaced documents"
              columns={[
                { key: 'type', header: 'Document', cell: (d) => <span className="font-medium text-ink-800">{d.label || DOCUMENT_LABEL[d.type]}{d.staff?.name ? <span className="text-ink-400"> · {d.staff.name}</span> : null}</span> },
                { key: 'number', header: 'Number', hideBelow: 'sm', cell: (d) => <span className="tnum">{d.number ?? '—'}</span> },
                { key: 'until', header: 'Valid until', cell: (d) => <span className="tnum whitespace-nowrap">{date(d.validUntil)}</span> },
                { key: 'status', header: 'Status', cell: (d) => <StatusBadge label={d.supersededAt ? 'Replaced' : DOC_STATUS[d.status].label} tone={d.supersededAt ? 'neutral' : DOC_STATUS[d.status].tone} /> },
                { key: 'at', header: 'Uploaded', hideBelow: 'md', cell: (d) => <span className="tnum whitespace-nowrap text-caption">{dateTime(d.uploadedAt)}</span> },
              ]}
              actions={(d) => (d.file ? <Button variant="ghost" size="sm" onClick={() => open(d)}><Eye />View</Button> : null)}
            />
          </div>
        ) : null}
      </Panel>
      <DocumentDialog intent={intent} pharmacists={(s as ComplianceSummary | null)?.pharmacists ?? []} onClose={() => setIntent(null)} onDone={reload} />
    </>
  )
}

function ChecklistRow({ label, who, state, document: d, canEdit, onUpload, onView }: { label: string; who: string | null; state: ComplianceState; document: ComplianceDocument | null; canEdit: boolean; onUpload: () => void; onView?: () => void }) {
  const Icon = state === 'verified' ? BadgeCheck : state === 'pending' ? Clock3 : state === 'expiring' ? CalendarClock : FileWarning
  const iconTone = state === 'verified' ? 'bg-vital-50 text-vital-600' : state === 'pending' || state === 'expiring' ? 'bg-caution-50 text-caution-600' : state === 'missing' ? 'bg-ink-50 text-ink-400' : 'bg-critical-50 text-critical-600'
  const renewing = Boolean(d?.replacedBy)
  const action = state === 'missing' ? 'Upload' : state === 'rejected' || state === 'expired' ? 'Upload again' : state === 'expiring' ? 'Upload renewal' : 'Replace'
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
      <div className={cn('grid size-10 shrink-0 place-items-center rounded-tile', iconTone)}>
        <Icon className="size-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-body-sm font-semibold text-ink-800">
          {label}
          {who ? <span className="font-normal text-ink-500"> · {who}</span> : null}
        </p>
        <p className="tnum truncate text-caption text-ink-400">
          {d ? [d.number, d.validUntil ? `valid until ${date(d.validUntil)}` : d.type === 'gst_certificate' ? 'no expiry' : null].filter(Boolean).join(' · ') || 'Uploaded' : 'Not uploaded yet'}
        </p>
        {state === 'rejected' && d?.review?.note ? <p className="mt-0.5 text-caption text-critical-700">KDC+: {d.review.note}</p> : null}
      </div>
      <StatusBadge label={stateLabel(state, d)} tone={STATE_TONE[state]} />
      {renewing ? <StatusBadge label="Renewal waiting" tone="pending" /> : null}
      <div className="flex gap-1">
        {onView ? <Button variant="ghost" size="sm" onClick={onView} aria-label={`View ${label}`}><Eye /></Button> : null}
        {canEdit && !renewing ? (
          <Button variant={state === 'verified' ? 'ghost' : 'secondary'} size="sm" onClick={onUpload}>
            {state === 'verified' ? <RefreshCw /> : <Upload />}
            {action}
          </Button>
        ) : null}
      </div>
    </li>
  )
}

function DocumentCard({ d, canEdit, onView, onReplace }: { d: ComplianceDocument; canEdit: boolean; onView: () => void; onReplace: () => void }) {
  const st = DOC_STATUS[d.status]
  const exp = d.expiry
  const bar = d.status === 'rejected' || exp?.state === 'expired' ? 'bg-critical-500' : d.status === 'pending' || exp?.state === 'expiring' ? 'bg-caution-500' : 'bg-vital-500'
  return (
    <article className="relative flex flex-col overflow-hidden rounded-tile bg-white ring-1 ring-ink-100">
      <span className={cn('absolute inset-y-0 left-0 w-1', bar)} aria-hidden />
      <div className="flex items-start justify-between gap-2 px-4 pt-3 pl-5">
        <div className="min-w-0">
          <h3 className="truncate text-body-sm font-semibold text-ink-900">{d.label || DOCUMENT_LABEL[d.type]}</h3>
          {d.staff?.name ? <p className="truncate text-caption text-ink-500">{d.staff.name}</p> : null}
        </div>
        <StatusBadge label={st.label} tone={st.tone} />
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 px-4 py-3 pl-5 text-caption">
        <div className="col-span-2">
          <dt className="text-ink-400">Number</dt>
          <dd className="tnum truncate text-body-sm text-ink-800">{d.number ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-ink-400">Valid from</dt>
          <dd className="tnum text-ink-700">{date(d.validFrom)}</dd>
        </div>
        <div>
          <dt className="text-ink-400">Valid until</dt>
          <dd className={cn('tnum', exp?.state === 'expired' ? 'font-semibold text-critical-700' : exp?.state === 'expiring' ? 'font-semibold text-caution-700' : 'text-ink-700')}>
            {d.validUntil ? date(d.validUntil) : 'No expiry'}
            {exp && exp.state !== 'valid' ? <span className="block text-micro font-medium">{exp.daysLeft < 0 ? `${-exp.daysLeft} days ago` : exp.daysLeft === 0 ? 'today' : `in ${exp.daysLeft} days`}</span> : null}
          </dd>
        </div>
      </dl>
      {d.status === 'rejected' && d.review?.note ? <p className="mx-4 mb-3 ml-5 rounded-chip bg-critical-50 px-2.5 py-1.5 text-caption text-critical-700">Rejected by KDC+: {d.review.note}</p> : null}
      {d.status === 'verified' && d.review?.at ? <p className="-mt-1 mb-3 px-4 pl-5 text-micro text-ink-400">Verified by {d.review.by ?? 'KDC+'} on {date(d.review.at)}</p> : null}
      <div className="mt-auto flex items-center gap-2 border-t border-ink-50 px-4 py-2 pl-5">
        <p className="min-w-0 flex-1 truncate text-caption text-ink-400" title={d.file?.name}>
          {d.file ? `${d.file.name} · ${sizeText(d.file.sizeBytes)}` : 'No file'}
        </p>
        {d.file ? <Button variant="ghost" size="sm" onClick={onView}><Eye />View</Button> : null}
        {canEdit && !d.replacedBy ? <Button variant="ghost" size="sm" onClick={onReplace}><RefreshCw />Replace</Button> : null}
        {d.replacedBy ? <span className="text-micro font-medium text-caution-700">Renewal waiting</span> : null}
      </div>
    </article>
  )
}
