'use client'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { FileSpreadsheet, Lock, RefreshCw } from 'lucide-react'
import { EmptyState, ErrorState, PageHeader } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { LIVE } from '@/lib/api/config'
import { count } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/app.store'
import { DOC_TYPE_LABEL, getReviewCounts, listChangeRequests, listDocuments, type ChangeStatus, type DocType } from '@/services/pharmacy-partner.service'
import { listPharmaciesInReview } from '@/services/live/pharmacy.service'
import { can } from '@/store/session.store'
import { useUrlSync } from '../kdc-store/ui'
import { QUEUE_ICONS, QueueTiles, type QueueTile } from './ApprovalsReview'
import { NewPharmacyCard, PharmacyQueueCard, PharmacyReviewSheet, groupByPharmacy } from './ApprovalsPharmacies'
import { NeedsServer } from '../inventory/shared'
import { ChangeItem } from './partner/ComplianceTab'
import { MedicineRequestsQueue } from './MedicineRequestsQueue'

export type ApprovalsTab = 'pharmacies' | 'medicines' | 'changes' | 'documents' | 'expiring'
const TABS: ApprovalsTab[] = ['pharmacies', 'medicines', 'changes', 'documents', 'expiring']
const TAB_LABEL: Record<ApprovalsTab, string> = { pharmacies: 'New pharmacies', medicines: 'New medicines', changes: 'Change requests', documents: 'Documents to verify', expiring: 'Expiring in 30 days' }
const TAB_HINT: Record<ApprovalsTab, string> = { pharmacies: 'Submitted, waiting to go live', medicines: 'Pharmacies asked to add to the catalogue', changes: 'Legal details partners asked to change', documents: 'Uploaded and waiting for KDC+', expiring: 'Verified, running out soon' }
const TAB_TONE: Record<ApprovalsTab, QueueTile<ApprovalsTab>['tone']> = { pharmacies: 'vital', medicines: 'brand', changes: 'critical', documents: 'brand', expiring: 'caution' }
const PAGE = 20
/** The documents queue loads this many at once to group them by pharmacy (the API's page cap). */
const GROUP_LIMIT = 100

/**
 * Admin → Pharmacy approvals: new pharmacies waiting to go live, partners' legal detail change
 * requests, compliance documents waiting for KDC+ (grouped by pharmacy) and verified documents
 * running out. Deciding needs pharmacy.approve.
 */
export function PharmacyApprovalsScreen({ initialTab = 'pharmacies' }: { initialTab?: ApprovalsTab }) {
  const [tab, setTabState] = useState<ApprovalsTab>(initialTab)
  const sync = useUrlSync()
  const [signal, reload] = useReloader()
  const counts = useResource(getReviewCounts, String(signal))
  const setTab = (t: ApprovalsTab) => {
    setTabState(t)
    sync({ tab: t === 'pharmacies' ? null : t })
  }
  // The nav badge counts these: refresh it after a decision.
  const done = () => {
    reload()
    useAppStore.getState().bumpData()
  }
  if (!LIVE) {
    return (
      <>
        <PageHeader title="Pharmacy approvals" description="New pharmacies, partners’ change requests and compliance documents." />
        <div className="rounded-card bg-white shadow-tile"><NeedsServer what="Pharmacy approvals" /></div>
      </>
    )
  }
  const c = counts.data
  const total = c ? c.pharmacies + c.medicines + c.changes + c.documents : null
  return (
    <>
      <PageHeader
        title="Pharmacy approvals"
        description="Everything partner pharmacies are waiting on KDC+ for: going live, new medicines for the catalogue, legal detail changes and compliance documents."
        actions={
          <div className="flex items-center gap-2">
            {total !== null ? (
              <span className={cn('tnum rounded-chip px-3 py-1.5 text-caption font-semibold ring-1', total ? 'bg-brand-50 text-brand-700 ring-brand-100' : 'bg-vital-50 text-vital-700 ring-vital-100')}>
                {total ? `${count(total)} waiting for you` : 'All caught up'}
              </span>
            ) : null}
            {tab === 'medicines' && can('pharmacy.edit') ? <Button asChild variant="secondary" size="sm"><Link href="/pharmacy/medicines/import"><FileSpreadsheet />Import from a spreadsheet</Link></Button> : null}
            <Button variant="secondary" size="sm" onClick={done} aria-label="Refresh"><RefreshCw />Refresh</Button>
          </div>
        }
      />
      {!can('pharmacy.approve') ? (
        <div className="mb-4 flex items-center gap-3 rounded-card bg-white px-4 py-3 shadow-tile ring-1 ring-ink-100">
          <span className="grid size-8 shrink-0 place-items-center rounded-tile bg-ink-50 text-ink-500"><Lock className="size-4" aria-hidden /></span>
          <p className="text-body-sm text-ink-600"><span className="font-semibold text-ink-800">View only.</span> You can see the queues; approving and verifying need the Pharmacy approve permission.</p>
        </div>
      ) : null}
      <QueueTiles<ApprovalsTab>
        value={tab}
        onChange={setTab}
        tiles={TABS.map((t) => ({ key: t, label: TAB_LABEL[t], hint: TAB_HINT[t], count: c ? c[t] : null, Icon: QUEUE_ICONS[t], tone: TAB_TONE[t] }))}
      />
      {tab === 'pharmacies' ? <PharmaciesQueue signal={signal} /> : tab === 'medicines' ? <MedicineRequestsQueue signal={signal} done={done} /> : tab === 'changes' ? <ChangesQueue signal={signal} done={done} /> : <DocumentsQueue key={tab} expiring={tab === 'expiring'} signal={signal} done={done} />}
    </>
  )
}

/** The white panel every queue sits in: title, count, what it is, and its filter. */
function QueuePanel({ title, total, unit, body, filter, children }: { title: string; total?: number | null; unit?: string; body: string; filter?: ReactNode; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-card bg-white shadow-tile ring-1 ring-ink-100">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 bg-gradient-to-b from-ink-50/70 to-white px-5 py-4">
        <div className="min-w-0 max-w-[720px]">
          <h2 className="flex flex-wrap items-center gap-2 font-display text-title-sm font-bold text-ink-900">
            {title}
            {total !== undefined && total !== null ? <span className="tnum rounded-chip bg-brand-50 px-2 py-0.5 text-caption font-bold text-brand-700 ring-1 ring-brand-100">{unit ?? count(total)}</span> : null}
          </h2>
          <p className="mt-0.5 text-caption text-ink-500">{body}</p>
        </div>
        {filter ? <div className="w-56 shrink-0">{filter}</div> : null}
      </header>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  )
}

function Loading({ h = 'h-28' }: { h?: string }) {
  return <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className={cn(h, 'w-full rounded-card')} />)}</div>
}

function PharmaciesQueue({ signal }: { signal: number }) {
  const fetcher = useCallback(() => listPharmaciesInReview(GROUP_LIMIT), [])
  const res = useResource(fetcher, String(signal), { keepOnError: true })
  const rows = useMemo(() => [...(res.data?.rows ?? [])].sort((a, b) => (a.onboardingSubmittedAt ?? '').localeCompare(b.onboardingSubmittedAt ?? '')), [res.data])
  return (
    <QueuePanel title="New pharmacies" total={res.data?.total} body="Pharmacies that filled in their details and documents in the Partner portal and submitted them. Open one to check everything, verify its documents, then approve it or ask for changes.">
      {res.error && !res.data ? (
        <ErrorState message={res.error} onRetry={res.reload} />
      ) : !res.data ? (
        <Loading />
      ) : !rows.length ? (
        <EmptyState title="No pharmacies waiting" body="A pharmacy appears here when its owner submits the onboarding form in the Partner portal." />
      ) : (
        <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {rows.map((p) => <NewPharmacyCard key={p.id} partner={p} />)}
        </ul>
      )}
    </QueuePanel>
  )
}

function ChangesQueue({ signal, done }: { signal: number; done: () => void }) {
  const [status, setStatus] = useState<ChangeStatus>('pending')
  const [limit, setLimit] = useState(PAGE)
  const fetcher = useCallback(() => listChangeRequests({ status, limit }), [status, limit])
  const res = useResource(fetcher, `${status}:${limit}:${signal}`, { keepOnError: true })
  const approve = can('pharmacy.approve')
  const rows = res.data?.rows ?? []
  return (
    <QueuePanel
      title="Change requests"
      total={res.data?.total}
      body="Legal details a partner asked to change (field, old → new, with the supporting document). Approving applies the change at once."
      filter={<Select value={status} onValueChange={(v) => { setStatus(v as ChangeStatus); setLimit(PAGE) }} ariaLabel="Status" options={[{ value: 'pending', label: 'Pending' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }, { value: 'withdrawn', label: 'Withdrawn' }]} />}
    >
      {res.error && !res.data ? (
        <ErrorState message={res.error} onRetry={res.reload} />
      ) : !res.data ? (
        <div className="space-y-2">{[0, 1].map((i) => <Skeleton key={i} className="h-28 w-full" />)}</div>
      ) : !rows.length ? (
        <EmptyState title={status === 'pending' ? 'No change requests waiting' : `No ${status} requests`} body="Partners ask for changes to their licence number, GSTIN, pharmacist, address or legal name from their portal." />
      ) : (
        <>
          <ul className="space-y-3">
            {rows.map((x) => <ChangeItem key={x.id} change={x} approve={approve} done={done} showPharmacy />)}
          </ul>
          {res.data.total > rows.length ? <div className="mt-4 flex justify-center"><Button variant="secondary" onClick={() => setLimit((l) => Math.min(100, l + PAGE))} disabled={limit >= 100}>Show more ({res.data.total - rows.length} more)</Button></div> : null}
        </>
      )}
    </QueuePanel>
  )
}

function DocumentsQueue({ expiring, signal, done }: { expiring: boolean; signal: number; done: () => void }) {
  const [type, setType] = useState<DocType | ''>('')
  const [open, setOpen] = useState<{ code: string; name: string } | null>(null)
  // Grouped by pharmacy, so load the queue in one go (the API's page cap) rather than page by page.
  const fetcher = useCallback(() => listDocuments(expiring ? { status: 'verified', expiringWithin: 30, type, limit: GROUP_LIMIT } : { status: 'pending', type, limit: GROUP_LIMIT }), [expiring, type])
  const res = useResource(fetcher, `${expiring}:${type}:${signal}`, { keepOnError: true })
  const approve = can('pharmacy.approve')
  const groups = useMemo(() => groupByPharmacy(res.data?.rows ?? [], expiring), [res.data, expiring])
  return (
    <QueuePanel
      title={expiring ? 'Expiring in 30 days' : 'Documents to verify'}
      total={res.data?.total}
      unit={res.data ? `${count(groups.length)} ${groups.length === 1 ? 'pharmacy' : 'pharmacies'} · ${count(res.data.total)} ${res.data.total === 1 ? 'document' : 'documents'}` : undefined}
      body={expiring ? 'Pharmacies with verified documents that expire within 30 days (or have expired). They are reminded at 30, 7 and 1 days; an expired drug licence puts the store on hold.' : 'Pharmacies with uploads waiting for KDC+. Open one to see its details next to every document it uploaded, then verify or reject each with a reason.'}
      filter={<Select value={type || 'all'} onValueChange={(v) => setType(v === 'all' ? '' : (v as DocType))} ariaLabel="Document type" options={[{ value: 'all', label: 'All document types' }, ...Object.entries(DOC_TYPE_LABEL).map(([value, label]) => ({ value, label }))]} />}
    >
      {res.error && !res.data ? (
        <ErrorState message={res.error} onRetry={res.reload} />
      ) : !res.data ? (
        <Loading />
      ) : !groups.length ? (
        <EmptyState title={expiring ? 'Nothing expiring soon' : 'No documents waiting'} body={expiring ? 'Pharmacies with verified documents running out in the next 30 days appear here.' : 'Pharmacies appear here when they upload documents in their portal’s onboarding or Compliance page.'} />
      ) : (
        <>
          <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {groups.map((g) => <PharmacyQueueCard key={g.code} group={g} expiring={expiring} onOpen={() => setOpen({ code: g.code, name: g.name })} />)}
          </ul>
          {res.data.total > res.data.rows.length ? <p className="mt-3 text-center text-caption text-ink-500">Showing the {count(res.data.rows.length)} oldest of {count(res.data.total)} documents; more pharmacies appear as these are reviewed.</p> : null}
        </>
      )}
      {open ? <PharmacyReviewSheet key={open.code} code={open.code} name={open.name} expiring={expiring} type={type} approve={approve} onClose={() => setOpen(null)} done={done} /> : null}
    </QueuePanel>
  )
}
