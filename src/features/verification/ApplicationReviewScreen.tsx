'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Download, ExternalLink, FileText, GraduationCap, Landmark, MessageSquareWarning, ShieldCheck, X, XCircle } from 'lucide-react'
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
import { nextApplicationId } from './next-application'
import { ApolloToggle } from '../doctors/ApolloToggle'

/** Rejecting records the reason; the applicant hears about it (and can replace the file) only through Request documents. */
const afterReject = (app: DoctorApplication) =>
  app.status === 'docs_requested' ? 'The applicant sees the reason in the doctor app and can replace the file before resubmitting.' : 'The applicant isn’t told until you request documents: you’ll be asked to send that request next.'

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

/** A fee, or "Not offered" for a type the doctor hasn't switched on (live sends no fee for those). */
const fee = (app: DoctorApplication, m: 'video' | 'clinic') => (app.offered?.[m] === false ? 'Not offered' : rupee(app.fees[m]))

type StepKey = 'documents' | 'qualifications' | 'council' | 'profile' | 'decision'
type StepState = 'done' | 'attention' | 'todo'

const practice = (app: DoctorApplication) => [app.hospital, app.locality].filter(Boolean).join(', ') || 'Not given'

/** The review, one step at a time, in the order a reviewer works: files, degrees, the register, the practice, then the decision. */
function stepsOf(app: DoctorApplication, profileSeen: boolean): { key: StepKey; title: string; hint: string; state: StepState }[] {
  const required = app.documents.filter((d) => d.required)
  const docsVerified = required.filter((d) => d.state === 'verified').length
  const qualsVerified = app.qualifications.filter((q) => q.state === 'verified').length
  const allChecked = outstandingChecks(app).length === 0
  return [
    {
      key: 'documents',
      title: 'Documents',
      hint: `${docsVerified} of ${required.length} required verified`,
      state: app.documents.some((d) => d.state === 'rejected') ? 'attention' : docsVerified === required.length ? 'done' : 'todo',
    },
    {
      key: 'qualifications',
      title: 'Qualifications',
      hint: app.qualifications.length ? `${qualsVerified} of ${app.qualifications.length} verified` : 'None listed',
      state: app.qualifications.some((q) => q.state === 'rejected') ? 'attention' : app.qualifications.length && qualsVerified === app.qualifications.length ? 'done' : 'todo',
    },
    {
      key: 'council',
      title: 'Council register',
      hint: app.councilCheck === 'matched' ? 'Matches' : app.councilCheck === 'mismatch' ? 'Doesn’t match' : 'Not checked',
      state: app.councilCheck === 'matched' ? 'done' : app.councilCheck === 'mismatch' ? 'attention' : 'todo',
    },
    { key: 'profile', title: 'Practice & fees', hint: 'Confirm the details', state: profileSeen ? 'done' : 'todo' },
    { key: 'decision', title: 'Decision', hint: allChecked ? 'Ready to approve' : 'Checks outstanding', state: app.status === 'approved' || app.status === 'rejected' ? 'done' : 'todo' },
  ]
}

function StepMark({ n, state, active }: { n: number; state: StepState; active: boolean }) {
  if (state === 'done') return <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-vital-600 text-white"><Check className="size-4" /></span>
  if (state === 'attention') return <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-critical-600 text-white"><X className="size-4" /></span>
  return <span className={cn('tnum flex size-7 shrink-0 items-center justify-center rounded-full text-caption font-bold', active ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-500')}>{n}</span>
}

export function ApplicationReviewScreen({ id }: { id: string }) {
  const router = useRouter()
  const fetcher = useCallback(() => getApplication(id), [id])
  const { data: app, error, reload } = useResource(fetcher, id)
  const [activeDoc, setActiveDoc] = useState('')
  const [decision, setDecision] = useState<'approved' | 'rejected' | null>(null)
  const [step, setStep] = useState<StepKey | null>(null)
  const [profileSeen, setProfileSeen] = useState(false)
  const [nextId, setNextId] = useState<string | null | undefined>(undefined)

  // After a decision: the next application waiting, oldest first, so the reviewer can carry on.
  const decidedNow = app?.status === 'approved' || app?.status === 'rejected'
  useEffect(() => {
    if (!decidedNow) return
    let alive = true
    nextApplicationId(id).then(
      (next) => alive && setNextId(next),
      () => alive && setNextId(null),
    )
    return () => {
      alive = false
    }
  }, [decidedNow, id])

  if (error) return <Panel><ErrorState message={error} onRetry={reload} /></Panel>
  if (!app) return <Skeleton className="h-96 rounded-card" />

  const decided = app.status === 'approved' || app.status === 'rejected'
  // Reviewing documents, qualifications and the register is verification.edit's; the decision is verification.approve's.
  const canReview = !decided && can('verification.edit')
  const canDecide = !decided && can('verification.approve')
  const steps = stepsOf(app, profileSeen || decided)
  // Opens on the first step that still needs work.
  const current: StepKey = step ?? (decided ? 'decision' : steps.find((s) => s.state !== 'done')?.key ?? 'decision')
  const index = steps.findIndex((s) => s.key === current)
  const done = steps.filter((s) => s.state === 'done').length
  const go = (k: StepKey) => {
    if (current === 'profile') setProfileSeen(true)
    setStep(k)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const nextStep = steps[index + 1]
  const prevStep = steps[index - 1]
  const blockers = outstandingChecks(app)
  const doc = app.documents.find((d) => d.id === activeDoc) ?? app.documents.find((d) => d.required && d.state !== 'verified') ?? app.documents[0]

  // Live: there's no council API; the reviewer looks the registration up and records what they found.
  const recordCheck = () =>
    openForm<{ result: 'matched' | 'mismatch'; note: string }>({
      title: 'Record the council register check',
      description: `Look up ${app.regNo} in the ${app.council} register, then record the result.`,
      fields: [
        { name: 'result', label: 'Result', type: 'select', required: true, full: true, options: [{ value: 'matched', label: 'Matches the application' }, { value: 'mismatch', label: 'Doesn’t match' }] },
        {
          name: 'note',
          label: 'Note',
          type: 'textarea',
          full: true,
          placeholder: 'What you found (required when it doesn’t match)',
          validate: (v, all) => {
            const n = String(v ?? '').trim().length
            if (all.result === 'mismatch' && n < 3) return 'Say what didn’t match (at least 3 characters).'
            return n && (n < 3 || n > 255) ? '3 to 255 characters, or leave it empty.' : undefined
          },
        },
      ],
      submitLabel: 'Record result',
      onSubmit: async (v) => { await act(() => recordCouncilCheck(app.id, v.result, v.note), 'Council check recorded'); reload() },
    })

  // Verifying a document moves on to the next one still to check.
  const verifyDoc = (d: ApplicationDocument) =>
    fire(() => reviewDocument(app.id, d.id, 'verified'), `${d.label} verified`, () => {
      const nextDoc = app.documents.find((x) => x.id !== d.id && x.file && x.state !== 'verified')
      if (nextDoc) setActiveDoc(nextDoc.id)
      reload()
    })
  const rejectDoc = (d: ApplicationDocument) =>
    confirmAction({
      title: `Reject ${d.label}?`, description: afterReject(app), confirmLabel: 'Reject document', destructive: true,
      reason: { label: 'Reason', options: REJECT_REASONS },
      onConfirm: async (reason) => {
        await act(() => reviewDocument(app.id, d.id, 'rejected', reason), `${d.label} rejected`)
        reload()
        askForDocs(`${d.label}: ${reason}`)
      },
    })
  const requestDocs = (message = '') =>
    openForm<{ message: string }>({
      title: 'Request documents',
      description: 'The applicant gets this message and the application moves to Docs requested, so they can replace files and resubmit.',
      fields: [{ name: 'message', label: 'What needs to change?', type: 'textarea', required: true, full: true, validate: (v) => { const n = String(v ?? '').trim().length; return n && (n < 5 || n > 500) ? '5 to 500 characters.' : undefined } }],
      initial: { message },
      submitLabel: 'Send request',
      onSubmit: async ({ message }) => { await act(() => requestDocuments(app.id, message), 'Documents requested'); reload() },
    })
  // A rejection alone tells the applicant nothing and they can't change files while it's in review: offer the request straight away.
  const askForDocs = (message: string) => {
    // After the confirmation dialog has closed.
    if (app.status !== 'docs_requested') window.setTimeout(() => requestDocs(message), 0)
  }

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2"><Link href="/doctors/verification"><ArrowLeft />Verification queue</Link></Button>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-title-lg text-ink-900">{app.name}</h1>
          <p className="text-body-sm text-ink-500">{app.specialty} · {app.council} · <span className="tnum">{app.regNo}</span> · submitted {dateTime(app.submittedAt)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={app.status} />
          {!decided ? <StatusBadge label={app.slaDueAt < new Date().toISOString() ? `Past review target (${dateTime(app.slaDueAt)})` : `Review by ${dateTime(app.slaDueAt)}`} tone={app.slaDueAt < new Date().toISOString() ? 'danger' : 'neutral'} /> : null}
          {canReview ? <Button variant="secondary" size="sm" onClick={() => requestDocs()}><MessageSquareWarning />Request documents</Button> : null}
        </div>
      </div>

      {app.status === 'docs_requested' && app.requestMessage ? (
        <div className="mb-4 rounded-tile bg-caution-50 px-4 py-3 text-body-sm text-caution-700">
          <span className="font-medium">Documents requested:</span> {app.requestMessage}
        </div>
      ) : null}

      {decided && app.decision ? (
        <div className={cn('mb-4 flex flex-wrap items-center justify-between gap-3 rounded-tile px-4 py-3 text-body-sm', app.decision.outcome === 'approved' ? 'bg-vital-50 text-vital-700' : 'bg-critical-50 text-critical-700')}>
          <span>
            <span className="font-medium">{app.decision.outcome === 'approved' ? 'Approved' : 'Rejected'}</span> by {app.decision.by} on {dateTime(app.decision.at)}. Reason: {app.decision.reason}{app.decision.note ? ` — ${app.decision.note}` : ''}.
            {app.linkedDoctorId ? <> <Link className="underline" href={`/doctors/${app.linkedDoctorId}`}>View doctor</Link></> : null}
          </span>
          {nextId ? <Button size="sm" onClick={() => router.push(`/doctors/verification/${encodeURIComponent(nextId)}`)}>Next application<ArrowRight /></Button> : nextId === null ? <span className="text-caption">No more applications waiting.</span> : null}
        </div>
      ) : null}

      {/* Progress: every step, its state, and where the reviewer is. */}
      <div className="mb-4 rounded-card bg-white p-3 shadow-tile ring-1 ring-ink-100">
        <div className="mb-3 flex items-center justify-between px-1">
          <p className="text-body-sm font-semibold text-ink-800">Step {index + 1} of {steps.length}: {steps[index].title}</p>
          <p className="tnum text-caption text-ink-500">{done} of {steps.length} complete</p>
        </div>
        <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-ink-100"><div className="h-full rounded-full bg-vital-600 transition-all" style={{ width: `${(done / steps.length) * 100}%` }} /></div>
        <ol className="grid grid-cols-1 gap-1.5 sm:grid-cols-5">
          {steps.map((s, i) => (
            <li key={s.key}>
              <button type="button" onClick={() => go(s.key)} aria-current={s.key === current ? 'step' : undefined} className={cn('flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left transition-colors', s.key === current ? 'bg-brand-50 ring-1 ring-brand-200' : 'hover:bg-ink-50')}>
                <StepMark n={i + 1} state={s.state} active={s.key === current} />
                <span className="min-w-0">
                  <span className="block truncate text-body-sm font-semibold text-ink-900">{s.title}</span>
                  <span className={cn('block truncate text-caption', s.state === 'attention' ? 'text-critical-700' : 'text-ink-500')}>{s.hint}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-3">
          {current === 'documents' ? (
            <Panel title="1. Check each document" description="Open each file, compare it with the application, then verify it or reject it with a reason. Required documents must all be verified." flush>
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
          ) : null}

          {current === 'qualifications' ? (
            <Panel title="2. Check the qualifications" description="Confirm each degree against the uploaded certificates.">
              {app.qualifications.length ? null : <EmptyState title="No qualifications listed" body="The applicant hasn’t added any qualifications." />}
              <ul className="divide-y divide-ink-50">
                {app.qualifications.map((q) => (
                  <li key={q.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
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
                          <Button variant="destructive-soft" size="sm" onClick={() => confirmAction({ title: `Reject ${q.degree}?`, description: afterReject(app), confirmLabel: 'Reject', destructive: true, reason: { label: 'Reason', placeholder: 'What is wrong with this qualification?', validate: (r) => (r.length < 3 || r.length > 255 ? '3 to 255 characters.' : undefined) }, onConfirm: async (reason) => { await act(() => reviewQualification(app.id, q.id, 'rejected', reason), `${q.degree} rejected`); reload(); askForDocs(`${q.degree}: ${reason}`) } })}><X />Reject</Button>
                          <Button variant="success" size="sm" disabled={q.state === 'verified'} onClick={() => fire(() => reviewQualification(app.id, q.id, 'verified'), `${q.degree} verified`, reload)}><Check />{q.state === 'verified' ? 'Verified' : 'Verify'}</Button>
                        </>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          {current === 'council' ? (
            <Panel title="3. Check the medical council register" description="Look the registration up in the council’s online register and record whether it matches the application.">
              <div className="flex items-center gap-2"><Landmark className="size-4 text-ink-300" /><span className="text-body-sm text-ink-700">{app.council}</span></div>
              <KV className="mt-3" items={[['Registration number', app.regNo], ['Name on application', app.name], ['Register result', <StatusBadge key="c" status={app.councilCheck} />], ...(app.councilNote ? [['Reviewer’s note', app.councilNote] as [string, string]] : [])]} />
              {canReview ? <Button className="mt-4" onClick={() => (LIVE ? recordCheck() : fire(() => runCouncilCheck(app.id), 'Council register checked', reload))}><ShieldCheck />{app.councilCheck === 'not_run' ? 'Record register check' : 'Record again'}</Button> : null}
            </Panel>
          ) : null}

          {current === 'profile' ? (
            <Panel title="4. Confirm the practice and fees" description="What patients will see once the doctor is approved.">
              <KV items={[['Gender', app.gender || 'Not given'], ['Qualification', app.qualification], ['Experience', `${app.experience} years`], ['Practice', practice(app)], ...(app.clinicAddress ? [['Clinic address', app.clinicAddress] as [string, string]] : []), ['City', app.city], ['Languages', app.languages.join(', ')], ['Video fee', fee(app, 'video')], ['In-person fee', fee(app, 'clinic')], ['Mobile', app.mobile], ['Email', app.email]]} />
              {app.doctorUserId ? (
                <div className="mt-4 border-t border-ink-50 pt-4">
                  <p className="mb-2 text-body-sm font-semibold text-ink-800">Hospital network</p>
                  <ApolloToggle userId={app.doctorUserId} value={Boolean(app.isApollo)} onChanged={reload} />
                </div>
              ) : null}
            </Panel>
          ) : null}

          {current === 'decision' ? (
            <Panel title="5. Make the decision" description="Approving takes the doctor live: they can sign in to the doctor app and patients can book them once their schedule is set.">
              <ul className="space-y-2">
                {steps.slice(0, 4).map((s) => (
                  <li key={s.key} className="flex items-center gap-2.5 text-body-sm">
                    {s.state === 'done' ? <CheckCircle2 className="size-4 text-vital-600" /> : s.state === 'attention' ? <XCircle className="size-4 text-critical-600" /> : <span className="size-4 rounded-full border-2 border-ink-200" />}
                    <span className="font-medium text-ink-800">{s.title}</span>
                    <span className="text-ink-500">· {s.hint}</span>
                    {s.state !== 'done' && !decided ? <button type="button" onClick={() => go(s.key)} className="text-caption font-medium text-brand-700 underline">Go to step</button> : null}
                  </li>
                ))}
              </ul>
              {!decided ? (
                blockers.length ? (
                  <p className="mt-4 rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700">Approve unlocks when every check passes. Still to do: {blockers.join('; ')}.</p>
                ) : (
                  <p className="mt-4 flex items-center gap-2 rounded-chip bg-vital-50 px-3 py-2 text-caption text-vital-700"><CheckCircle2 className="size-4" />All required checks have passed.</p>
                )
              ) : null}
              {canDecide ? (
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  {canReview ? <Button variant="secondary" onClick={() => requestDocs()}><MessageSquareWarning />Request documents</Button> : null}
                  <Button variant="destructive-soft" onClick={() => setDecision('rejected')}><XCircle />Reject</Button>
                  <Button variant="success" onClick={() => setDecision('approved')} disabled={blockers.length > 0}><CheckCircle2 />Approve doctor</Button>
                </div>
              ) : !decided ? <p className="mt-4 text-caption text-ink-500">You can review this application; approving or rejecting needs the verification approver role.</p> : null}
            </Panel>
          ) : null}

          {/* Step navigation */}
          <div className="flex items-center justify-between">
            {prevStep ? <Button variant="ghost" onClick={() => go(prevStep.key)}><ArrowLeft />{prevStep.title}</Button> : <span />}
            {nextStep ? <Button onClick={() => go(nextStep.key)}>Next: {nextStep.title}<ArrowRight /></Button> : null}
          </div>
        </div>

        <div className="space-y-3">
          <Panel title="Applicant">
            <KV className="sm:grid-cols-1" items={[['Specialty', app.specialty], ['Gender', app.gender || 'Not given'], ['Qualification', app.qualification], ['Experience', `${app.experience} years`], ['Practice', practice(app)], ['Mobile', app.mobile], ['Email', app.email], ['Reviewer', app.reviewer ?? 'Unassigned'], ['Review due', dateTime(app.slaDueAt)]]} />
          </Panel>
          {app.history?.length ? (
            <Panel title="Earlier applications">
              <ul className="space-y-2">
                {app.history.map((h) => (
                  <li key={h.id} className="text-body-sm">
                    <span className="flex items-center justify-between gap-2"><span className="tnum text-ink-600">Submitted {dateTime(h.submittedAt)}</span><StatusBadge status={h.outcome ?? h.status} /></span>
                    {h.reason ? <span className="block text-caption text-ink-500">{h.reason}</span> : null}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>
      {decision ? <DecisionDialog app={app} outcome={decision} onClose={() => setDecision(null)} onDecided={reload} /> : null}
    </>
  )
}
