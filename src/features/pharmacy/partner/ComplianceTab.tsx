'use client'
import { useCallback, useMemo, useState } from 'react'
import Link from 'next/link'
import { BadgeCheck, Eye, FileText, Paperclip, Plus, RefreshCw, ShieldAlert, Upload, UserRound, XCircle } from 'lucide-react'
import { ErrorState } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { date, dateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { changeDocument, documentFile, getCompliance, listChangeRequests, listPartnerDocuments, replacePartnerDocument, uploadPartnerDocument, uploadPartnerDocumentFile, DOC_TYPE_LABEL, type ChangeRequest, type ComplianceState, type DocType, type PharmacyDocument } from '@/services/pharmacy-partner.service'
import { can } from '@/store/session.store'
import { DocumentDialog, type DocumentIntent, type DocumentSubmitter } from '../../pharmacy-portal/compliance/DocumentDialog'
import { Callout } from '../../pharmacy-portal/settings/shared'
import { Card, TabSkeleton } from './SettingsTab'
import { ChangeDiff, ComplianceChip, DocumentChip, approveChangeAction, openFile, rejectChangeAction, rejectDocumentAction, verifyDocumentAction } from './shared'

/** Documents the server allows beyond the required checklist, shown as optional rows. */
const OPTIONAL: DocType[] = ['fssai', 'trade_licence']

/** The checklist state of a type from its current copies (as the server's summary decides it). */
function stateOf(d: PharmacyDocument | undefined): ComplianceState {
  if (!d) return 'missing'
  if (d.status !== 'verified') return d.status
  return d.expiry?.state === 'expired' ? 'expired' : d.expiry?.state === 'expiring' ? 'expiring' : 'verified'
}

/**
 * Admin → partner → Documents (compliance, Wave 3): the compliance-hold banner, the checklist
 * (20B, 21B, GST, each pharmacist, then FSSAI and trade licence), every document with View,
 * Upload / Replace on the pharmacy's behalf (pharmacy.edit) and Verify / Reject
 * (pharmacy.approve, which may also verify on upload), and pending legal change requests.
 * The pharmacy can upload the same documents in its portal.
 */
export function ComplianceTab({ code, onChanged, isNew }: { code: string; onChanged?: () => void; isNew?: boolean }) {
  const [tick, setTick] = useState(0)
  const [history, setHistory] = useState(false)
  const [intent, setIntent] = useState<DocumentIntent | null>(null)
  const fetchCompliance = useCallback(() => getCompliance(code), [code])
  const comp = useResource(fetchCompliance, `${code}:${tick}`, { keepOnError: true })
  const fetchDocs = useCallback(() => listPartnerDocuments(code, history), [code, history])
  const docs = useResource(fetchDocs, `${code}:${history}:${tick}`, { keepOnError: true })
  const fetchChanges = useCallback(() => listChangeRequests({ pharmacy: code, status: 'pending', limit: 50 }), [code])
  const changes = useResource(fetchChanges, `${code}:${tick}`, { keepOnError: true })
  const approve = can('pharmacy.approve')
  const edit = can('pharmacy.edit')
  const submitter = useMemo<DocumentSubmitter>(
    () => ({
      kdc: true,
      canVerify: approve,
      uploadFile: uploadPartnerDocumentFile,
      upload: (input) => uploadPartnerDocument(code, input),
      replace: (id, input) => replacePartnerDocument(code, id, input),
    }),
    [code, approve],
  )
  const done = () => {
    setTick((t) => t + 1)
    onChanged?.()
  }
  /** Upload when nothing usable is on file; otherwise replace the copy shown (unless a renewal already waits). */
  const uploadFor = (type: DocType, d: PharmacyDocument | null, staffId?: number): DocumentIntent => (d && !d.replacedBy ? { mode: 'replace', document: d } : { mode: 'upload', type, staffId })
  const rowActions = (type: DocType, d: PharmacyDocument | null, state: ComplianceState, staffId?: number) => (
    <RowActions doc={d} state={state} approve={approve} edit={edit} done={done} onUpload={() => setIntent(uploadFor(type, d, staffId))} />
  )

  if (comp.error) return <ErrorState message={comp.error} onRetry={comp.reload} />
  if (!comp.data) return <TabSkeleton />
  const c = comp.data
  const pendingChanges = changes.data?.rows ?? []
  const current = (docs.data ?? []).filter((d) => d.current)
  const optional = OPTIONAL.map((type) => {
    const list = current.filter((d) => d.type === type)
    const d = list.find((x) => x.status === 'verified') ?? list[0]
    return { type, document: d ?? null, state: stateOf(d) }
  })
  const missingRequired = c.requirements.filter((r) => r.state === 'missing').length
  return (
    <div className="space-y-3">
      {isNew && missingRequired && edit ? (
        <Callout tone="info" icon={Upload} title="Next: upload the partner’s documents">
          Add its drug licences (Form 20B and 21B) and GST certificate below{c.pharmacists.length ? ', and each pharmacist’s registration' : ''}. Each counts once verified; the pharmacy can also upload them in its portal.
        </Callout>
      ) : null}
      {c.complianceHold ? (
        <div role="alert" className="flex items-start gap-3 rounded-tile bg-critical-50 px-4 py-3 text-critical-800 ring-1 ring-critical-200 ring-inset">
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-critical-600" aria-hidden />
          <div className="min-w-0">
            <p className="font-medium">On compliance hold{c.complianceHold.since ? ` since ${date(c.complianceHold.since)}` : ''}</p>
            <p className="text-body-sm">{c.complianceHold.reason ?? `The drug licence expired${c.dlValidUntil ? ` on ${date(c.dlValidUntil)}` : ''}`}. It can’t be assigned orders (no override) and doesn’t count for checkout. Verifying a renewed 20B / 21B licence lifts the hold at once.</p>
          </div>
        </div>
      ) : null}

      <Card
        title="Checklist"
        description={`Drug licence ${c.licenceNo ?? '—'}${c.dlValidUntil ? ` · valid until ${date(c.dlValidUntil)}` : ''}${c.pendingReview ? ` · ${c.pendingReview} waiting for review` : ''}`}
        actions={edit ? <Button size="sm" variant="secondary" onClick={() => setIntent({ mode: 'upload' })}><Plus />Upload document</Button> : undefined}
      >
        <ul className="divide-y divide-ink-50">
          {c.requirements.map((r) => (
            <ChecklistRow key={r.type} icon={FileText} title={r.label} sub={docSub(r.document)} chip={<ComplianceChip state={r.state} doc={r.document} />} note={r.state === 'rejected' ? r.document?.review?.note : null} actions={rowActions(r.type, r.document, r.state)} />
          ))}
          {c.pharmacists.map((p) => (
            <ChecklistRow key={p.staffId} icon={UserRound} title={`Pharmacist: ${p.name}`} sub={[p.pharmacistRegNo ? `Reg. ${p.pharmacistRegNo}` : 'No registration number', p.regValidUntil ? `valid until ${date(p.regValidUntil)}` : null].filter(Boolean).join(' · ')} chip={<ComplianceChip state={p.state} doc={p.document} />} note={p.state === 'rejected' ? p.document?.review?.note : null} actions={rowActions('pharmacist_registration', p.document, p.state, p.staffId)} />
          ))}
          {docs.data
            ? optional.map((o) => (
                <ChecklistRow key={o.type} icon={FileText} title={`${DOC_TYPE_LABEL[o.type]} (if held)`} sub={docSub(o.document)} chip={<ComplianceChip state={o.state} doc={o.document} />} note={o.state === 'rejected' ? o.document?.review?.note : null} actions={rowActions(o.type, o.document, o.state)} />
              ))
            : null}
        </ul>
        {!c.pharmacists.length ? <p className="mt-2 text-caption text-ink-400">No staff pharmacists yet: registrations appear for staff with the pharmacist designation (Details → Partner portal accounts).</p> : null}
      </Card>

      {pendingChanges.length ? (
        <Card title="Legal detail changes" description={`${pendingChanges.length} waiting for KDC+`}>
          <ul className="space-y-3">
            {pendingChanges.map((x) => <ChangeItem key={x.id} change={x} approve={approve} done={done} />)}
          </ul>
        </Card>
      ) : null}

      <Card
        title="Documents"
        description={history ? 'Current and replaced copies' : 'Current copies'}
        actions={<Button size="sm" variant="ghost" onClick={() => setHistory((h) => !h)} aria-pressed={history}>{history ? 'Hide replaced' : 'Show replaced'}</Button>}
      >
        {docs.error ? (
          <ErrorState message={docs.error} onRetry={docs.reload} />
        ) : !docs.data ? (
          <Skeleton className="h-24 w-full" />
        ) : !docs.data.length ? (
          <p className="text-body-sm text-ink-400">No documents uploaded yet.{edit ? ' Upload them from the checklist above, or' : ''} the pharmacy uploads them in its portal (Compliance).</p>
        ) : (
          <ul className="divide-y divide-ink-50">
            {docs.data.map((d) => <DocumentRow key={d.id} doc={d} approve={approve} done={done} onReplace={edit && d.current && !d.replacedBy ? () => setIntent({ mode: 'replace', document: d }) : undefined} />)}
          </ul>
        )}
      </Card>
      <DocumentDialog intent={intent} pharmacists={c.pharmacists} onClose={() => setIntent(null)} onDone={done} submitter={submitter} />
    </div>
  )
}

const docSub = (d: PharmacyDocument | null) => (d ? [d.number ? `No. ${d.number}` : null, d.validUntil ? `valid until ${date(d.validUntil)}` : d.validUntil === null && (d.type === 'gst_certificate' || d.type === 'other') ? 'no expiry' : null].filter(Boolean).join(' · ') || 'Uploaded' : 'Not uploaded')

/** A checklist row's buttons: View, Verify / Reject when waiting (pharmacy.approve), Upload / Replace (pharmacy.edit). */
function RowActions({ doc: d, state, approve, edit, done, onUpload }: { doc: PharmacyDocument | null; state: ComplianceState; approve: boolean; edit: boolean; done: () => void; onUpload: () => void }) {
  const renewing = Boolean(d?.replacedBy)
  const label = state === 'missing' ? 'Upload' : state === 'rejected' || state === 'expired' ? 'Upload again' : state === 'expiring' ? 'Upload renewal' : 'Replace'
  return (
    <span className="flex shrink-0 flex-wrap items-center justify-end gap-1">
      {d?.file ? <Button size="sm" variant="ghost" onClick={() => void openFile(() => documentFile(d.id))} aria-label={`View ${d.label}`} title={d.file.name}><Eye /></Button> : null}
      {approve && d && d.current && d.status === 'pending' ? (
        <>
          <Button size="sm" variant="destructive-soft" onClick={() => rejectDocumentAction(d, done)}><XCircle />Reject</Button>
          <Button size="sm" variant="success" onClick={() => verifyDocumentAction(d, done)}><BadgeCheck />Verify</Button>
        </>
      ) : null}
      {renewing ? <span className="text-caption font-medium text-caution-700">Renewal waiting</span> : null}
      {edit && !renewing ? (
        <Button size="sm" variant={state === 'verified' ? 'ghost' : 'secondary'} onClick={onUpload}>
          {state === 'missing' ? <Upload /> : <RefreshCw />}
          {label}
        </Button>
      ) : null}
    </span>
  )
}

function ChecklistRow({ icon: Icon, title, sub, chip, note, actions }: { icon: React.ComponentType<{ className?: string }>; title: string; sub: string; chip: React.ReactNode; note?: string | null; actions?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink-50 text-ink-400"><Icon className="size-4" /></span>
      <span className="min-w-0 flex-1 basis-48">
        <span className="block truncate text-body-sm font-medium text-ink-800">{title}</span>
        <span className="tnum block truncate text-caption text-ink-500">{sub}</span>
        {note ? <span className="block text-caption text-critical-700">Rejected: {note}</span> : null}
      </span>
      {chip}
      {actions}
    </li>
  )
}

const complianceHref = (code: string) => `/pharmacy/partners/${encodeURIComponent(code)}?tab=compliance`
const PharmacyLink = ({ p }: { p: { code: string; name: string } }) => <Link href={complianceHref(p.code)} className="font-medium text-brand-700 hover:underline">{p.name}</Link>

export function DocumentRow({ doc: d, approve, done, showPharmacy, onReplace }: { doc: PharmacyDocument; approve: boolean; done: () => void; showPharmacy?: boolean; onReplace?: () => void }) {
  return (
    <li className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5', !d.current && 'opacity-60')}>
      <span className="min-w-0 flex-1 basis-60">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-body-sm font-medium text-ink-800">{d.label}</span>
          <DocumentChip doc={d} />
        </span>
        <span className="tnum block text-caption text-ink-500">
          {showPharmacy && d.pharmacy ? <><PharmacyLink p={d.pharmacy} /> · </> : null}
          {[d.staff ? d.staff.name : null, d.number ? `No. ${d.number}` : null, d.validFrom ? `from ${date(d.validFrom)}` : null, d.validUntil ? `until ${date(d.validUntil)}` : null].filter(Boolean).join(' · ') || '—'}
        </span>
        <span className="block text-caption text-ink-400">
          Uploaded {dateTime(d.uploadedAt)}{d.uploadedBy?.name ? ` by ${d.uploadedBy.name}${d.uploadedBy.kdc ? ' (KDC+)' : ''}` : ''}
          {d.review?.at ? ` · ${d.status === 'rejected' ? 'rejected' : 'reviewed'} ${dateTime(d.review.at)}${d.review.by ? ` by ${d.review.by}` : ''}` : ''}
        </span>
        {d.review?.note ? <span className={cn('block text-caption', d.status === 'rejected' ? 'text-critical-700' : 'text-ink-500')}>“{d.review.note}”</span> : null}
      </span>
      <span className="flex shrink-0 flex-wrap items-center gap-1.5">
        {d.file ? <Button size="sm" variant="ghost" onClick={() => void openFile(() => documentFile(d.id))} title={d.file.name}><Eye />View file</Button> : null}
        {approve && d.current && d.status === 'pending' ? (
          <>
            <Button size="sm" variant="destructive-soft" onClick={() => rejectDocumentAction(d, done)}><XCircle />Reject</Button>
            <Button size="sm" variant="success" onClick={() => verifyDocumentAction(d, done)}><BadgeCheck />Verify</Button>
          </>
        ) : null}
        {onReplace ? <Button size="sm" variant="ghost" onClick={onReplace}><RefreshCw />Replace</Button> : null}
      </span>
    </li>
  )
}

export function ChangeItem({ change: x, approve, done, showPharmacy }: { change: ChangeRequest; approve: boolean; done: () => void; showPharmacy?: boolean }) {
  return (
    <li className="rounded-tile bg-ink-50/60 p-3 ring-1 ring-ink-100 ring-inset">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-body-sm font-semibold text-ink-900">{showPharmacy && x.pharmacy ? <><PharmacyLink p={x.pharmacy} /> · </> : null}{x.label}</p>
          <p className="text-caption text-ink-500">Requested {dateTime(x.createdAt)}{x.requestedBy?.name ? ` by ${x.requestedBy.name}` : ''}</p>
        </div>
        <span className="flex flex-wrap items-center gap-1.5">
          {x.documentFileId ? <Button size="sm" variant="ghost" onClick={() => void openFile(() => changeDocument(x.id))}><Paperclip />Document</Button> : <span className="text-caption text-ink-400">No document</span>}
          {approve && x.status === 'pending' ? (
            <>
              <Button size="sm" variant="destructive-soft" onClick={() => rejectChangeAction(x, done)}><XCircle />Reject</Button>
              <Button size="sm" variant="success" onClick={() => approveChangeAction(x, done)}><BadgeCheck />Approve</Button>
            </>
          ) : null}
        </span>
      </div>
      <ChangeDiff change={x} />
      {x.note ? <p className="mt-2 text-caption text-ink-600">Pharmacy’s note: “{x.note}”</p> : null}
      {x.status !== 'pending' ? <p className="mt-2 text-caption font-medium text-ink-600">{x.status === 'approved' ? 'Approved' : x.status === 'rejected' ? 'Rejected' : 'Withdrawn by the pharmacy'}{x.decidedAt ? ` ${dateTime(x.decidedAt)}` : ''}{x.decidedBy ? ` by ${x.decidedBy}` : ''}</p> : null}
      {x.decisionNote ? <p className="mt-1 text-caption text-ink-500">KDC+ note: “{x.decisionNote}”</p> : null}
    </li>
  )
}
