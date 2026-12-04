'use client'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Check, CheckCircle2, Download, ExternalLink, FileText, GraduationCap, Landmark, MessageSquareWarning, ShieldCheck, X, XCircle } from 'lucide-react'
import { EmptyState, ErrorState, KV, Panel, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { dateTime, rupee } from '@/lib/format'
import { fire, act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { getApplication, outstandingChecks, requestDocuments, reviewDocument, reviewQualification, runCouncilCheck } from '@/services/verification.service'
import { LIVE } from '@/lib/api/config'
import { saveBlob } from '@/lib/api/http'
import { errorText } from '@/lib/api/errors'
import { documentFile, recordCouncilCheck } from '@/services/live/verification.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { ApplicationDocument, DoctorApplication } from '@/types'
import { DecisionDialog } from './DecisionDialog'
import { ApolloToggle } from '../doctors/ApolloToggle'

const REJECT_REASONS = ['Document is blurred', 'Expired — upload current copy', 'Name does not match registration', 'Wrong document uploaded'].map((value) => ({ value, label: value }))

/** The uploaded file, fetched with the session (the content route needs the bearer token): images and PDFs inline, anything else to download. */
function UploadedDocument({ doc }: { doc: ApplicationDocument & { fileId: number } }) {
  const [file, setFile] = useState<{ url: string; blob: Blob; name: string | null } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    let made: string | null = null
    documentFile(doc.fileId).then(
      (f) => {
        made = URL.createObjectURL(f.blob)
        if (alive) setFile({ url: made, blob: f.blob, name: f.name })
      },
      (e) => alive && setFailed(errorText(e)),
    )
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [doc.fileId])
  if (failed) return <EmptyState title="Couldn’t open this document" body={failed} />
  if (!file) return <Skeleton className="h-96 w-full rounded-tile" />
  const mime = file.blob.type || doc.mime || ''
  const name = file.name ?? doc.file
  return (
    <div>
      <div className="overflow-hidden rounded-tile bg-ink-50 ring-1 ring-ink-100">
        {mime.startsWith('image/') ? (
          // eslint-disable-next-line @next/next/no-img-element -- a blob URL from an authenticated download
          <img src={file.url} alt={doc.label} className="mx-auto max-h-[560px] w-auto object-contain" />
        ) : mime === 'application/pdf' ? (
          <iframe src={file.url} title={doc.label} className="h-[560px] w-full bg-white" />
        ) : (
          <EmptyState title="No preview for this file type" body="Download it to check the document." />
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-caption text-ink-400">
        <span className="truncate">{name} · {doc.size}</span>
        <span className="flex gap-1">
          <Button variant="ghost" size="sm" asChild><a href={file.url} target="_blank" rel="noopener noreferrer"><ExternalLink />Open</a></Button>
          <Button variant="ghost" size="sm" onClick={() => saveBlob(file.blob, name)}><Download />Download</Button>
        </span>
      </div>
    </div>
  )
}

/** Live: the uploaded file. Demo: a clearly marked specimen built from the application fields. */
function DocumentPreview({ app, doc }: { app: DoctorApplication; doc: ApplicationDocument }) {
  if (doc.state === 'missing' || !doc.file) return <EmptyState title="Nothing uploaded" body="This document has not been submitted yet." />
  if (LIVE) return doc.fileId ? <UploadedDocument key={doc.fileId} doc={{ ...doc, fileId: doc.fileId }} /> : <EmptyState title="File unavailable" body="The upload could not be found. Request the document again." />
  return (
    <div className="relative overflow-hidden rounded-tile bg-ink-50 p-4">
      <div className="relative mx-auto max-w-md rounded-chip bg-white p-6 shadow-tile">
        <p className="text-center font-display text-[15px] font-bold text-ink-900">{doc.label}</p>
        <p className="mt-0.5 text-center text-caption text-ink-400">{app.council}</p>
        <div className="my-4 h-px bg-ink-100" />
        <KV items={[['Name', app.name], ['Registration', app.regNo], ['Specialty', app.specialty], ['Issued to', app.city]]} />
        <p className="mt-4 text-caption text-ink-400">{doc.file} · {doc.size}</p>
        <span className="absolute top-3 right-3 rounded-chip bg-ink-50 px-2 py-0.5 text-micro font-semibold tracking-wide text-ink-400 uppercase">Specimen</span>
      </div>
    </div>
  )
}

export function ApplicationReviewScreen({ id }: { id: string }) {
  const fetcher = useCallback(() => getApplication(id), [id])
  const { data: app, error, reload } = useResource(fetcher, id)
  const [activeDoc, setActiveDoc] = useState('')
  const [decision, setDecision] = useState<'approved' | 'rejected' | null>(null)

  if (error) return <Panel><ErrorState message={error} onRetry={reload} /></Panel>
  if (!app) return <Skeleton className="h-96 rounded-card" />

  const decided = app.status === 'approved' || app.status === 'rejected'
  // Reviewing documents, qualifications and the register is verification.edit's; the decision is verification.approve's.
  const canReview = !decided && can('verification.edit')
  const canDecide = !decided && can('verification.approve')
  const doc = app.documents.find((d) => d.id === activeDoc) ?? app.documents[0]
  const blockers = outstandingChecks(app)
  // Live: there's no council API; the reviewer looks the registration up and records what they found.
  const recordCheck = () =>
    openForm<{ result: 'matched' | 'mismatch'; note: string }>({
      title: 'Record the council register check',
      description: `Look up ${app.regNo} in the ${app.council} register, then record the result.`,
      fields: [
        { name: 'result', label: 'Result', type: 'select', required: true, full: true, options: [{ value: 'matched', label: 'Matches the application' }, { value: 'mismatch', label: 'Doesn’t match' }] },
        { name: 'note', label: 'Note', type: 'textarea', full: true, placeholder: 'Optional: what you found' },
      ],
      submitLabel: 'Record result',
      onSubmit: async (v) => { await act(() => recordCouncilCheck(app.id, v.result, v.note), 'Council check recorded'); reload() },
    })

  const verifyDoc = (d: ApplicationDocument) => fire(() => reviewDocument(app.id, d.id, 'verified'), `${d.label} verified`, reload)
  const rejectDoc = (d: ApplicationDocument) =>
    confirmAction({
      title: `Reject ${d.label}?`, description: 'The applicant will be asked to upload it again.', confirmLabel: 'Reject document', destructive: true,
      reason: { label: 'Reason', options: REJECT_REASONS },
      onConfirm: async (reason) => {
        await act(() => reviewDocument(app.id, d.id, 'rejected', reason), `${d.label} rejected`)
        reload()
      },
    })

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2"><Link href="/doctors/verification"><ArrowLeft />Verification queue</Link></Button>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-title-lg text-ink-900">{app.name}</h1>
          <p className="text-body-sm text-ink-500">{app.specialty} · <span className="tnum">{app.id}</span> · submitted {dateTime(app.submittedAt)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={app.status} />
          {canReview ? <Button variant="secondary" onClick={() => openForm<{ message: string }>({ title: 'Request documents', description: 'The applicant gets this message and the application moves to Docs requested.', fields: [{ name: 'message', label: 'What needs to change?', type: 'textarea', required: true, full: true }], submitLabel: 'Send request', onSubmit: async ({ message }) => { await act(() => requestDocuments(app.id, message), 'Documents requested'); reload() } })}><MessageSquareWarning />Request documents</Button> : null}
          {canDecide ? (
            <>
              <Button variant="destructive-soft" onClick={() => setDecision('rejected')}><XCircle />Reject</Button>
              <Button onClick={() => setDecision('approved')}><CheckCircle2 />Approve</Button>
            </>
          ) : null}
        </div>
      </div>

      {decided && app.decision ? (
        <div className={cn('mb-3 rounded-tile px-4 py-3 text-body-sm', app.decision.outcome === 'approved' ? 'bg-vital-50 text-vital-700' : 'bg-critical-50 text-critical-700')}>
          <span className="font-medium">{app.decision.outcome === 'approved' ? 'Approved' : 'Rejected'}</span> by {app.decision.by} on {dateTime(app.decision.at)}. Reason: {app.decision.reason}{app.decision.note ? ` — ${app.decision.note}` : ''}.
          {app.linkedDoctorId ? <> <Link className="underline" href={`/doctors/${app.linkedDoctorId}`}>View doctor</Link></> : null}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-3">
          <Panel title="Documents" description={`${app.documents.filter((d) => d.state === 'verified').length} of ${app.documents.length} verified`} flush>
            <div className="grid grid-cols-1 md:grid-cols-[280px_minmax(0,1fr)]">
              <ul className="p-2">
                {app.documents.map((d) => (
                  <li key={d.id}>
                    <button type="button" onClick={() => setActiveDoc(d.id)} aria-current={d.id === doc?.id} className={cn('flex w-full items-center gap-2 rounded-[10px] px-3 py-2 text-left', d.id === doc?.id ? 'bg-brand-50' : 'hover:bg-ink-50')}>
                      <FileText className="size-4 shrink-0 text-ink-300" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body-sm font-medium text-ink-800">{d.label}{d.required ? '' : ' (optional)'}</span>
                        <span className="mt-0.5 flex items-center justify-between gap-2">
                          <span className="truncate text-caption text-ink-400">{d.file || 'Not uploaded'}</span>
                          <StatusBadge status={d.state} />
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="border-t border-ink-50 p-4 md:border-t-0 md:border-l">
                {!doc ? <EmptyState title="No documents" body="The applicant hasn’t uploaded any documents." /> : <>
                <DocumentPreview app={app} doc={doc} />
                {doc.note ? <p className="mt-3 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">Rejected: {doc.note}</p> : null}
                {canReview && doc.file ? (
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <Button variant="destructive-soft" size="sm" onClick={() => rejectDoc(doc)}><X />Reject document</Button>
                    <Button variant="success" size="sm" onClick={() => verifyDoc(doc)} disabled={doc.state === 'verified'}><Check />{doc.state === 'verified' ? 'Verified' : 'Verify document'}</Button>
                  </div>
                ) : null}
                </>}
              </div>
            </div>
          </Panel>
          <Panel title="Qualifications">
            {app.qualifications.length ? null : <EmptyState title="No qualifications listed" body="The applicant hasn’t added any qualifications." />}
            <ul className="divide-y divide-ink-50">
              {app.qualifications.map((q) => (
                <li key={q.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <GraduationCap className="size-4 shrink-0 text-ink-300" />
                    <span className="min-w-0">
                      <span className="block font-medium text-ink-800">{q.degree}</span>
                      <span className="tnum block text-caption text-ink-400">{q.org} · {q.years}</span>
                      {q.note ? <span className="block text-caption text-critical-700">{q.note}</span> : null}
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <StatusBadge status={q.state} />
                    {canReview ? (
                      <>
                        <Button variant="ghost" size="icon-sm" aria-label={`Verify ${q.degree}`} disabled={q.state === 'verified'} onClick={() => fire(() => reviewQualification(app.id, q.id, 'verified'), `${q.degree} verified`, reload)}><Check /></Button>
                        <Button variant="ghost" size="icon-sm" aria-label={`Reject ${q.degree}`} onClick={() => confirmAction({ title: `Reject ${q.degree}?`, confirmLabel: 'Reject', destructive: true, reason: { label: 'Reason', placeholder: 'What is wrong with this qualification?' }, onConfirm: async (reason) => { await act(() => reviewQualification(app.id, q.id, 'rejected', reason), `${q.degree} rejected`); reload() } })}><X /></Button>
                      </>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
        <div className="space-y-3">
          <Panel title="State medical council check">
            <div className="flex items-center gap-2"><Landmark className="size-4 text-ink-300" /><span className="text-body-sm text-ink-700">{app.council}</span></div>
            <KV className="mt-3" items={[['Registration number', app.regNo], ['Register result', <StatusBadge key="c" status={app.councilCheck} />]]} />
            {canReview ? <Button variant="secondary" size="sm" className="mt-3" onClick={() => (LIVE ? recordCheck() : fire(() => runCouncilCheck(app.id), 'Council register checked', reload))}><ShieldCheck />{app.councilCheck === 'not_run' ? 'Run register check' : 'Re-run check'}</Button> : null}
          </Panel>
          <Panel title="Ready to approve?">
            {blockers.length ? (
              <>
                <p className="text-body-sm text-ink-500">{blockers.length} {blockers.length === 1 ? 'check' : 'checks'} outstanding:</p>
                <ul className="mt-2 space-y-1 text-body-sm text-ink-700">{blockers.map((b) => <li key={b} className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-caution-500" />{b}</li>)}</ul>
              </>
            ) : <p className="flex items-center gap-2 text-body-sm text-vital-700"><CheckCircle2 className="size-4" />All required checks have passed.</p>}
          </Panel>
          {app.doctorUserId ? (
            <Panel title="Hospital network">
              <ApolloToggle userId={app.doctorUserId} value={Boolean(app.isApollo)} onChanged={reload} />
            </Panel>
          ) : null}
          <Panel title="Applicant">
            <KV className="sm:grid-cols-1" items={[['Qualification', app.qualification], ['Experience', `${app.experience} years`], ['Practice', `${app.hospital}, ${app.locality}`], ['Mobile', app.mobile], ['Email', app.email], ['Languages', app.languages.join(', ')], ['Proposed fees', `Video ${rupee(app.fees.video)} · Audio ${rupee(app.fees.audio)} · In-person ${rupee(app.fees.clinic)}`], ['Reviewer', app.reviewer ?? 'Unassigned'], ['Review due', dateTime(app.slaDueAt)]]} />
          </Panel>
        </div>
      </div>
      {decision ? <DecisionDialog app={app} outcome={decision} onClose={() => setDecision(null)} onDecided={reload} /> : null}
    </>
  )
}
