'use client'
import { useCallback, useState } from 'react'
import { EmptyState, ErrorState, PageHeader } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { LIVE } from '@/lib/api/config'
import { count } from '@/lib/format'
import { useAppStore } from '@/store/app.store'
import { DOC_TYPE_LABEL, getReviewCounts, listChangeRequests, listDocuments, type ChangeStatus, type DocType } from '@/services/pharmacy-partner.service'
import { can } from '@/store/session.store'
import { useUrlSync } from '../kdc-store/ui'
import { DocumentReviewCard, QUEUE_ICONS, QueueTiles } from './ApprovalsReview'
import { NeedsServer } from '../inventory/shared'
import { ChangeItem } from './partner/ComplianceTab'

export type ApprovalsTab = 'changes' | 'documents' | 'expiring'
const TAB_LABEL: Record<ApprovalsTab, string> = { changes: 'Change requests', documents: 'Documents to verify', expiring: 'Expiring in 30 days' }
const TAB_HINT: Record<ApprovalsTab, string> = { changes: 'Legal details partners asked to change', documents: 'Uploaded and waiting for KDC+', expiring: 'Verified, running out soon' }
const PAGE = 20

/**
 * Admin → Pharmacy approvals (Wave 3): partners' legal detail change requests (field, old → new,
 * document; Approve / Reject with a reason) and compliance documents waiting for KDC+, plus
 * verified documents running out. Deciding needs pharmacy.approve.
 */
export function PharmacyApprovalsScreen({ initialTab = 'changes' }: { initialTab?: ApprovalsTab }) {
  const [tab, setTabState] = useState<ApprovalsTab>(initialTab)
  const sync = useUrlSync()
  const [signal, reload] = useReloader()
  const counts = useResource(getReviewCounts, String(signal))
  const setTab = (t: ApprovalsTab) => {
    setTabState(t)
    sync({ tab: t === 'changes' ? null : t })
  }
  // The nav badge counts these: refresh it after a decision.
  const done = () => {
    reload()
    useAppStore.getState().bumpData()
  }
  if (!LIVE) {
    return (
      <>
        <PageHeader title="Pharmacy approvals" description="Partners’ change requests and compliance documents." />
        <div className="rounded-card bg-white shadow-tile"><NeedsServer what="Pharmacy approvals" /></div>
      </>
    )
  }
  const c = counts.data
  return (
    <>
      <PageHeader title="Pharmacy approvals" description="Partners’ legal detail changes and compliance documents waiting for KDC+. Approving applies the change at once; verifying a drug licence moves the pharmacy’s licence validity." />
      {!can('pharmacy.approve') ? <p className="mb-3 rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600">You can see the queues. Deciding needs the Pharmacy approve permission.</p> : null}
      <QueueTiles<ApprovalsTab>
        value={tab}
        onChange={setTab}
        tiles={(['changes', 'documents', 'expiring'] as ApprovalsTab[]).map((t) => ({
          key: t,
          label: TAB_LABEL[t],
          hint: TAB_HINT[t],
          count: c ? (t === 'changes' ? c.changes : t === 'documents' ? c.documents : c.expiring) : null,
          Icon: QUEUE_ICONS[t],
          tone: t === 'expiring' ? 'caution' : t === 'documents' ? 'brand' : 'critical',
        }))}
      />
      {tab === 'changes' ? <ChangesQueue signal={signal} done={done} /> : <DocumentsQueue key={tab} expiring={tab === 'expiring'} signal={signal} done={done} />}
    </>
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
    <section className="rounded-card bg-white p-4 shadow-tile sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-caption text-ink-500">{res.data ? `${count(res.data.total)} ${status === 'pending' ? 'waiting' : status}` : ' '}</p>
        <div className="w-44">
          <Select value={status} onValueChange={(v) => { setStatus(v as ChangeStatus); setLimit(PAGE) }} ariaLabel="Status" options={[{ value: 'pending', label: 'Pending' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }, { value: 'withdrawn', label: 'Withdrawn' }]} />
        </div>
      </div>
      {res.error ? (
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
    </section>
  )
}

function DocumentsQueue({ expiring, signal, done }: { expiring: boolean; signal: number; done: () => void }) {
  const [type, setType] = useState<DocType | ''>('')
  const [limit, setLimit] = useState(PAGE)
  const fetcher = useCallback(() => listDocuments(expiring ? { status: 'verified', expiringWithin: 30, type, limit } : { status: 'pending', type, limit }), [expiring, type, limit])
  const res = useResource(fetcher, `${expiring}:${type}:${limit}:${signal}`, { keepOnError: true })
  const approve = can('pharmacy.approve')
  const rows = res.data?.rows ?? []
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 max-w-[720px]">
          <h2 className="flex items-center gap-2 font-display text-title-sm font-bold text-ink-900">
            {expiring ? 'Expiring in 30 days' : 'Documents to verify'}
            {res.data ? <span className="tnum rounded-chip bg-brand-50 px-2 py-0.5 text-caption font-bold text-brand-700">{count(res.data.total)}</span> : null}
          </h2>
          <p className="mt-0.5 text-caption text-ink-500">{expiring ? 'Verified documents that expire within 30 days (or have expired). The pharmacy is reminded at 30, 7 and 1 days; an expired drug licence puts it on hold.' : 'Uploaded or replaced by the pharmacy. Open the file, check the number and dates, then verify or reject with a reason.'}</p>
        </div>
        <div className="w-56">
          <Select value={type || 'all'} onValueChange={(v) => { setType(v === 'all' ? '' : (v as DocType)); setLimit(PAGE) }} ariaLabel="Document type" options={[{ value: 'all', label: 'All document types' }, ...Object.entries(DOC_TYPE_LABEL).map(([value, label]) => ({ value, label }))]} />
        </div>
      </div>
      {res.error ? (
        <ErrorState message={res.error} onRetry={res.reload} />
      ) : !res.data ? (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-56 w-full rounded-card" />)}</div>
      ) : !rows.length ? (
        <EmptyState title={expiring ? 'Nothing expiring soon' : 'No documents waiting'} body={expiring ? 'Verified documents running out in the next 30 days appear here.' : 'Documents partners upload in their portal’s Compliance page appear here.'} />
      ) : (
        <>
          <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {rows.map((d) => <DocumentReviewCard key={d.id} doc={d} approve={approve && !expiring} done={done} />)}
          </ul>
          {res.data.total > rows.length ? <div className="mt-4 flex justify-center"><Button variant="secondary" onClick={() => setLimit((l) => Math.min(100, l + PAGE))} disabled={limit >= 100}>Show more ({res.data.total - rows.length} more)</Button></div> : null}
        </>
      )}
    </section>
  )
}
