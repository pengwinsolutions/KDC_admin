'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
<<<<<<< HEAD
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Download, ExternalLink, FileText, GraduationCap, Landmark, MessageSquareWarning, ShieldCheck, X, XCircle } from 'lucide-react'
import { EmptyState, ErrorState, KV, Panel, StatusBadge } from '@/components/data/primitives'
=======
import { ArrowLeft, AtSign, BadgeCheck, Building2, CalendarClock, Check, CheckCircle2, CircleDashed, Clock3, Download, ExternalLink, FileText, GraduationCap, Hospital, IndianRupee, Landmark, MapPin, MessageSquareWarning, Phone, ShieldCheck, Stethoscope, UserRound, X, XCircle } from 'lucide-react'
import { Avatar, EmptyState, ErrorState, InfoCard, KV, Panel, StatusBadge, statusLabel } from '@/components/data/primitives'
>>>>>>> 10626d071353502149f7f4b717e8d7049df1624f
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { dateTime, rupee } from '@/lib/format'
import { fire, act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { getApplication, listQueue, outstandingChecks, requestDocuments, reviewDocument, reviewQualification, runCouncilCheck } from '@/services/verification.service'
import { LIVE } from '@/lib/api/config'
import { saveBlob } from '@/lib/api/http'
import { errorText } from '@/lib/api/errors'
import { documentFile, recordCouncilCheck } from '@/services/live/verification.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { ApplicationDocument, CouncilCheck, DocumentState, DoctorApplication } from '@/types'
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

<<<<<<< HEAD
type StepKey = 'documents' | 'qualifications' | 'council' | 'profile' | 'decision'
type StepState = 'done' | 'attention' | 'todo'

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
      state: app.qualifications.some((q) => q.state === 'rejected') ? 'attention' : qualsVerified === app.qualifications.length ? 'done' : 'todo',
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

=======

/** A coloured round icon for a document or qualification state. */
const STATE_ICON: Record<DocumentState, { icon: React.ComponentType<{ className?: string }>; cls: string }> = {
  verified: { icon: Check, cls: 'bg-vital-500 text-white' },
  rejected: { icon: X, cls: 'bg-critical-500 text-white' },
  pending: { icon: Clock3, cls: 'bg-caution-100 text-caution-700' },
  missing: { icon: CircleDashed, cls: 'bg-ink-100 text-ink-400' },
}
function StateDot({ state, className }: { state: DocumentState; className?: string }) {
  const { icon: Icon, cls } = STATE_ICON[state]
  return <span className={cn('grid size-6 shrink-0 place-items-center rounded-full', cls, className)}><Icon className="size-3.5" /></span>
}

const COUNCIL: Record<CouncilCheck, { label: string; cls: string }> = {
  matched: { label: 'Matches the register', cls: 'text-vital-700' },
  mismatch: { label: 'Doesn’t match', cls: 'text-critical-700' },
  not_run: { label: 'Not checked yet', cls: 'text-caution-700' },
}

/** One step of the review: an icon, a label, how far along it is, and a thin progress bar. */
function Step({ icon: Icon, label, value, hint, done, total, tint }: { icon: React.ComponentType<{ className?: string }>; label: string; value: React.ReactNode; hint: React.ReactNode; done: number; total: number; tint: string }) {
  const pct = total ? Math.round((done / total) * 100) : 0
  const complete = total > 0 && done === total
  return (
    <div className="relative overflow-hidden rounded-[18px] bg-white p-4 shadow-tile">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-caption font-semibold text-ink-500">{label}</p>
          <p className="tnum mt-0.5 font-display text-[22px] leading-8 font-extrabold tracking-tight text-ink-900">{value}</p>
        </div>
        <span className={cn('grid size-10 shrink-0 place-items-center rounded-[12px] bg-linear-to-br text-white shadow-sm', complete ? 'from-vital-500 to-emerald-600' : tint)}>
          {complete ? <BadgeCheck className="size-[18px]" /> : <Icon className="size-[18px]" />}
        </span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink-100">
        <div className={cn('h-full rounded-full bg-linear-to-r transition-all', complete ? 'from-vital-500 to-emerald-500' : tint)} style={{ width: `${pct}%` }} />
      </div>
      <p className="tnum mt-1.5 truncate text-caption text-ink-400">{hint}</p>
    </div>
  )
}

/** A circular progress ring for the readiness card. */
function Ring({ pct }: { pct: number }) {
  const r = 26
  const c = 2 * Math.PI * r
  return (
    <span className="relative grid size-16 shrink-0 place-items-center">
      <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="stroke-ink-100" />
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" strokeLinecap="round" className={pct === 100 ? 'stroke-vital-500' : 'stroke-brand-500'} strokeDasharray={c} strokeDashoffset={c - (c * pct) / 100} />
      </svg>
      <span className="tnum font-display text-body-sm font-extrabold text-ink-900">{pct}%</span>
    </span>
  )
}

const fee = (n: number | null | undefined) => (n ? rupee(n) : 'Not offered')

>>>>>>> 10626d071353502149f7f4b717e8d7049df1624f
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
    listQueue({ page: 1, pageSize: 5, sort: { key: 'submittedAt', dir: 'asc' } }).then(
      (p) => alive && setNextId(p.rows.find((a) => a.id !== id)?.id ?? null),
      () => alive && setNextId(null),
    )
    return () => {
      alive = false
    }
  }, [decidedNow, id])

  if (error) return <Panel><ErrorState message={error} onRetry={reload} /></Panel>
  if (!app) return (
    <div className="space-y-4">
      <Skeleton className="h-44 rounded-[22px]" />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[118px] rounded-[18px]" />)}</div>
      <Skeleton className="h-96 rounded-[20px]" />
    </div>
  )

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
<<<<<<< HEAD
  const doc = app.documents.find((d) => d.id === activeDoc) ?? app.documents.find((d) => d.required && d.state !== 'verified') ?? app.documents[0]
=======

  const required = app.documents.filter((d) => d.required)
  const docsDone = required.filter((d) => d.state === 'verified').length
  const qualsDone = app.qualifications.filter((q) => q.state === 'verified').length
  const councilDone = app.councilCheck === 'matched' ? 1 : 0
  const totalChecks = required.length + app.qualifications.length + 1
  const doneChecks = docsDone + qualsDone + councilDone
  const readiness = decided ? 100 : totalChecks ? Math.round((doneChecks / totalChecks) * 100) : 0
  const overdue = !decided && app.slaDueAt < new Date().toISOString()
>>>>>>> 10626d071353502149f7f4b717e8d7049df1624f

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

  // Verifying a document moves on to the next one still to check.
  const verifyDoc = (d: ApplicationDocument) =>
    fire(() => reviewDocument(app.id, d.id, 'verified'), `${d.label} verified`, () => {
      const nextDoc = app.documents.find((x) => x.id !== d.id && x.file && x.state !== 'verified')
      if (nextDoc) setActiveDoc(nextDoc.id)
      reload()
    })
  const rejectDoc = (d: ApplicationDocument) =>
    confirmAction({
      title: `Reject ${d.label}?`, description: 'The applicant will be asked to upload it again.', confirmLabel: 'Reject document', destructive: true,
      reason: { label: 'Reason', options: REJECT_REASONS },
      onConfirm: async (reason) => {
        await act(() => reviewDocument(app.id, d.id, 'rejected', reason), `${d.label} rejected`)
        reload()
      },
    })
<<<<<<< HEAD
  const requestDocs = () =>
    openForm<{ message: string }>({ title: 'Request documents', description: 'The applicant gets this message and the application moves to Docs requested.', fields: [{ name: 'message', label: 'What needs to change?', type: 'textarea', required: true, full: true }], submitLabel: 'Send request', onSubmit: async ({ message }) => { await act(() => requestDocuments(app.id, message), 'Documents requested'); reload() } })
=======
  const requestDocs = () => openForm<{ message: string }>({ title: 'Request documents', description: 'The applicant gets this message and the application moves to Docs requested.', fields: [{ name: 'message', label: 'What needs to change?', type: 'textarea', required: true, full: true }], submitLabel: 'Send request', onSubmit: async ({ message }) => { await act(() => requestDocuments(app.id, message), 'Documents requested'); reload() } })
  const councilAction = () => (LIVE ? recordCheck() : fire(() => runCouncilCheck(app.id), 'Council register checked', reload))
>>>>>>> 10626d071353502149f7f4b717e8d7049df1624f

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2"><Link href="/doctors/verification"><ArrowLeft />Verification queue</Link></Button>
<<<<<<< HEAD
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-title-lg text-ink-900">{app.name}</h1>
          <p className="text-body-sm text-ink-500">{app.specialty} · {app.council} · <span className="tnum">{app.regNo}</span> · submitted {dateTime(app.submittedAt)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={app.status} />
          {!decided ? <StatusBadge label={app.slaDueAt < new Date().toISOString() ? `Past review target (${dateTime(app.slaDueAt)})` : `Review by ${dateTime(app.slaDueAt)}`} tone={app.slaDueAt < new Date().toISOString() ? 'danger' : 'neutral'} /> : null}
          {canReview ? <Button variant="secondary" size="sm" onClick={requestDocs}><MessageSquareWarning />Request documents</Button> : null}
=======

      {/* Hero */}
      <section className="mb-4 overflow-hidden rounded-[22px] bg-white shadow-tile">
        <div className="hero-gradient relative h-24 px-5 sm:px-6" aria-hidden>
          <span className="absolute top-4 right-5 flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-caption font-semibold text-white ring-1 ring-white/25 backdrop-blur-sm">
            <ShieldCheck className="size-3.5" />Doctor verification
          </span>
        </div>
        <div className="flex flex-wrap items-start gap-4 px-5 pb-5 sm:px-6">
          <span className="relative -mt-10 rounded-full bg-white p-1 shadow-card"><Avatar name={app.name} size="lg" /></span>
          <div className="min-w-0 flex-1 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate font-display text-title-md text-ink-900">{app.name}</h1>
              <StatusBadge status={app.status} />
              {app.isApollo ? <StatusBadge label="Apollo" tone="info" /> : null}
            </div>
            <p className="mt-0.5 text-body-sm text-ink-500">{[app.specialty, app.qualification, `${app.experience} ${app.experience === 1 ? 'yr' : 'yrs'} experience`].filter(Boolean).join(' · ')}</p>
            <div className="tnum mt-2 flex flex-wrap gap-2 text-caption">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ink-50 px-2.5 py-1 text-ink-600"><FileText className="size-3.5 text-ink-400" />{app.doctorCode ?? app.id}</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ink-50 px-2.5 py-1 text-ink-600"><CalendarClock className="size-3.5 text-ink-400" />Submitted {dateTime(app.submittedAt)}</span>
              {!decided ? (
                <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1', overdue ? 'bg-critical-50 text-critical-700' : 'bg-caution-50 text-caution-700')}><Clock3 className="size-3.5" />{overdue ? 'Overdue since' : 'Review due'} {dateTime(app.slaDueAt)}</span>
              ) : null}
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ink-50 px-2.5 py-1 text-ink-600"><UserRound className="size-3.5 text-ink-400" />{app.reviewer ?? 'No reviewer yet'}</span>
            </div>
          </div>
          <div className="flex w-full flex-wrap gap-2 pt-3 sm:w-auto">
            {canReview ? <Button variant="secondary" onClick={requestDocs}><MessageSquareWarning />Request documents</Button> : null}
            {canDecide ? (
              <>
                <Button variant="destructive-soft" onClick={() => setDecision('rejected')}><XCircle />Reject</Button>
                <Button onClick={() => setDecision('approved')}><CheckCircle2 />Approve</Button>
              </>
            ) : null}
          </div>
>>>>>>> 10626d071353502149f7f4b717e8d7049df1624f
        </div>
      </section>

      {decided && app.decision ? (
<<<<<<< HEAD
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
                          <Button variant="destructive-soft" size="sm" onClick={() => confirmAction({ title: `Reject ${q.degree}?`, confirmLabel: 'Reject', destructive: true, reason: { label: 'Reason', placeholder: 'What is wrong with this qualification?' }, onConfirm: async (reason) => { await act(() => reviewQualification(app.id, q.id, 'rejected', reason), `${q.degree} rejected`); reload() } })}><X />Reject</Button>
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
              <KV className="mt-3" items={[['Registration number', app.regNo], ['Name on application', app.name], ['Register result', <StatusBadge key="c" status={app.councilCheck} />]]} />
              {canReview ? <Button className="mt-4" onClick={() => (LIVE ? recordCheck() : fire(() => runCouncilCheck(app.id), 'Council register checked', reload))}><ShieldCheck />{app.councilCheck === 'not_run' ? 'Record register check' : 'Record again'}</Button> : null}
            </Panel>
          ) : null}

          {current === 'profile' ? (
            <Panel title="4. Confirm the practice and fees" description="What patients will see once the doctor is approved.">
              <KV items={[['Qualification', app.qualification], ['Experience', `${app.experience} years`], ['Practice', `${app.hospital}, ${app.locality}`], ['City', app.city], ['Languages', app.languages.join(', ')], ['Video fee', rupee(app.fees.video)], ['In-person fee', rupee(app.fees.clinic)], ['Mobile', app.mobile], ['Email', app.email]]} />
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
                  {canReview ? <Button variant="secondary" onClick={requestDocs}><MessageSquareWarning />Request documents</Button> : null}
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
            <KV className="sm:grid-cols-1" items={[['Specialty', app.specialty], ['Qualification', app.qualification], ['Experience', `${app.experience} years`], ['Practice', `${app.hospital}, ${app.locality}`], ['Mobile', app.mobile], ['Email', app.email], ['Reviewer', app.reviewer ?? 'Unassigned'], ['Review due', dateTime(app.slaDueAt)]]} />
          </Panel>
=======
        <div className={cn('mb-4 flex items-start gap-3 rounded-[18px] px-4 py-3.5 text-body-sm ring-1', app.decision.outcome === 'approved' ? 'bg-vital-50 text-vital-700 ring-vital-100' : 'bg-critical-50 text-critical-700 ring-critical-100')}>
          <span className={cn('grid size-9 shrink-0 place-items-center rounded-full text-white', app.decision.outcome === 'approved' ? 'bg-vital-500' : 'bg-critical-500')}>
            {app.decision.outcome === 'approved' ? <CheckCircle2 className="size-5" /> : <XCircle className="size-5" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{app.decision.outcome === 'approved' ? 'Approved' : 'Rejected'} by {app.decision.by} on {dateTime(app.decision.at)}</p>
            <p className="opacity-90">Reason: {app.decision.reason}{app.decision.note ? ` — ${app.decision.note}` : ''}</p>
          </div>
          {app.linkedDoctorId ? <Button variant="secondary" size="sm" asChild><Link href={`/doctors/${app.linkedDoctorId}`}>View doctor</Link></Button> : null}
        </div>
      ) : null}

      {/* Progress */}
      <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Step icon={FileText} label="Required documents" value={`${docsDone} / ${required.length}`} hint={`${app.documents.length} uploaded in all`} done={docsDone} total={required.length} tint="from-blue-500 to-indigo-600" />
        <Step icon={GraduationCap} label="Qualifications" value={`${qualsDone} / ${app.qualifications.length}`} hint={app.qualifications.length ? 'Degrees verified' : 'None listed'} done={qualsDone} total={app.qualifications.length} tint="from-violet-500 to-fuchsia-600" />
        <Step icon={Landmark} label="Council register" value={<span className={cn('text-[18px]', COUNCIL[app.councilCheck].cls)}>{COUNCIL[app.councilCheck].label}</span>} hint={app.regNo} done={councilDone} total={1} tint="from-cyan-500 to-teal-600" />
        <Step icon={ShieldCheck} label="Overall" value={decided ? statusLabel(app.status) : `${readiness}%`} hint={decided ? 'Decision recorded' : blockers.length ? `${blockers.length} ${blockers.length === 1 ? 'check' : 'checks'} left` : 'Ready to approve'} done={decided ? 1 : doneChecks} total={decided ? 1 : totalChecks} tint="from-amber-500 to-orange-600" />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          <Panel title="Documents" description={`${app.documents.filter((d) => d.state === 'verified').length} of ${app.documents.length} verified`} flush>
            <div className="grid grid-cols-1 md:grid-cols-[320px_minmax(0,1fr)]">
              <ul className="space-y-1.5 p-3">
                {app.documents.map((d) => {
                  const active = d.id === doc?.id
                  return (
                    <li key={d.id}>
                      <button type="button" onClick={() => setActiveDoc(d.id)} aria-current={active} className={cn('flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left ring-1 transition-all', active ? 'bg-brand-50 ring-brand-200 shadow-sm' : 'ring-transparent hover:bg-ink-50 hover:ring-ink-100')}>
                        <StateDot state={d.state} />
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 text-body-sm leading-5 font-semibold text-ink-800">{d.label}</span>
                          <span className="block truncate text-caption text-ink-400">{d.file || 'Not uploaded'}{d.required ? '' : ' · optional'}</span>
                        </span>
                        <StatusBadge status={d.state} />
                      </button>
                    </li>
                  )
                })}
              </ul>
              <div className="border-t border-ink-50 p-4 md:border-t-0 md:border-l">
                {!doc ? <EmptyState title="No documents" body="The applicant hasn’t uploaded any documents." /> : <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <StateDot state={doc.state} className="size-8" />
                    <div className="min-w-0">
                      <p className="truncate font-display text-[15px] font-bold text-ink-900">{doc.label}</p>
                      <p className="text-caption text-ink-400">{doc.required ? 'Required document' : 'Optional document'}</p>
                    </div>
                  </div>
                  {canReview && doc.file ? (
                    <div className="flex flex-wrap gap-2">
                      <Button variant="destructive-soft" size="sm" onClick={() => rejectDoc(doc)}><X />Reject</Button>
                      <Button variant="success" size="sm" onClick={() => verifyDoc(doc)} disabled={doc.state === 'verified'}><Check />{doc.state === 'verified' ? 'Verified' : 'Verify'}</Button>
                    </div>
                  ) : null}
                </div>
                {doc.note ? <p className="mb-3 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">Rejected: {doc.note}</p> : null}
                <DocumentPreview app={app} doc={doc} />
                </>}
              </div>
            </div>
          </Panel>

          <Panel title="Qualifications" description={app.qualifications.length ? `${qualsDone} of ${app.qualifications.length} verified` : undefined}>
            {app.qualifications.length ? (
              <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {app.qualifications.map((q) => (
                  <li key={q.id} className="flex min-w-0 flex-col gap-3 rounded-[16px] bg-ink-50/40 p-4 ring-1 ring-ink-100/80">
                    <div className="flex items-start gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-linear-to-br from-violet-500 to-fuchsia-600 text-white"><GraduationCap className="size-[18px]" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-ink-900">{q.degree}</p>
                        <p className="tnum text-caption text-ink-500">{q.org}</p>
                        <p className="tnum text-caption text-ink-400">{q.years}</p>
                      </div>
                      <StatusBadge status={q.state} />
                    </div>
                    {q.note ? <p className="rounded-chip bg-critical-50 px-3 py-1.5 text-caption text-critical-700">{q.note}</p> : null}
                    {canReview ? (
                      <div className="flex justify-end gap-2 border-t border-ink-100 pt-3">
                        <Button variant="destructive-soft" size="sm" onClick={() => confirmAction({ title: `Reject ${q.degree}?`, confirmLabel: 'Reject', destructive: true, reason: { label: 'Reason', placeholder: 'What is wrong with this qualification?' }, onConfirm: async (reason) => { await act(() => reviewQualification(app.id, q.id, 'rejected', reason), `${q.degree} rejected`); reload() } })}><X />Reject</Button>
                        <Button variant="success" size="sm" disabled={q.state === 'verified'} onClick={() => fire(() => reviewQualification(app.id, q.id, 'verified'), `${q.degree} verified`, reload)}><Check />{q.state === 'verified' ? 'Verified' : 'Verify'}</Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : <EmptyState title="No qualifications listed" body="The applicant hasn’t added any qualifications." />}
          </Panel>
        </div>

        <div className="min-w-0 space-y-4">
          <Panel title="Ready to approve?">
            <div className="flex items-center gap-4">
              <Ring pct={readiness} />
              <div className="min-w-0">
                <p className="font-display text-[15px] font-bold text-ink-900">{decided ? 'Decision recorded' : blockers.length ? `${blockers.length} ${blockers.length === 1 ? 'check' : 'checks'} outstanding` : 'All checks passed'}</p>
                <p className="tnum text-caption text-ink-400">{doneChecks} of {totalChecks} required checks done</p>
              </div>
            </div>
            {!decided && blockers.length ? (
              <ul className="mt-4 space-y-2">
                {blockers.map((b) => (
                  <li key={b} className="flex items-start gap-2.5 rounded-[12px] bg-caution-50/70 px-3 py-2 text-body-sm text-ink-700">
                    <Clock3 className="mt-0.5 size-4 shrink-0 text-caution-600" />{b}
                  </li>
                ))}
              </ul>
            ) : !decided ? (
              <p className="mt-4 flex items-center gap-2 rounded-[12px] bg-vital-50 px-3 py-2 text-body-sm text-vital-700"><CheckCircle2 className="size-4" />Everything is verified. You can approve.</p>
            ) : null}
          </Panel>

          <InfoCard icon={Landmark} title="State medical council" tint="from-cyan-500 to-teal-600" className="bg-white shadow-tile ring-0">
            <p className="text-body-sm font-medium text-ink-800">{app.council}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-[12px] bg-ink-50 px-3 py-2">
                <p className="text-micro font-semibold tracking-wide text-ink-400 uppercase">Registration</p>
                <p className="tnum truncate text-body-sm font-semibold text-ink-900">{app.regNo}</p>
              </div>
              <div className="rounded-[12px] bg-ink-50 px-3 py-2">
                <p className="text-micro font-semibold tracking-wide text-ink-400 uppercase">Register</p>
                <p className={cn('truncate text-body-sm font-semibold', COUNCIL[app.councilCheck].cls)}>{COUNCIL[app.councilCheck].label}</p>
              </div>
            </div>
            {canReview ? <Button variant="secondary" size="sm" className="mt-3 w-full" onClick={councilAction}><ShieldCheck />{app.councilCheck === 'not_run' ? (LIVE ? 'Record register check' : 'Run register check') : 'Check again'}</Button> : null}
          </InfoCard>

          {app.doctorUserId ? (
            <InfoCard icon={Hospital} title="Hospital network" tint="from-sky-500 to-blue-600" className="bg-white shadow-tile ring-0">
              <ApolloToggle userId={app.doctorUserId} value={Boolean(app.isApollo)} onChanged={reload} />
            </InfoCard>
          ) : null}

          <InfoCard icon={Stethoscope} title="Practice" tint="from-blue-500 to-indigo-600" className="bg-white shadow-tile ring-0">
            <KV className="sm:grid-cols-1" items={[
              ['Qualification', app.qualification || '—'],
              ['Experience', `${app.experience} ${app.experience === 1 ? 'year' : 'years'}`],
              ['Hospital / clinic', <span key="h" className="inline-flex items-center gap-1.5"><Building2 className="size-3.5 text-ink-300" />{[app.hospital, app.locality].filter(Boolean).join(', ') || '—'}</span>],
              ['Languages', app.languages.length ? <span key="l" className="flex flex-wrap gap-1">{app.languages.map((l) => <span key={l} className="rounded-full bg-brand-50 px-2 py-0.5 text-caption text-brand-700">{l}</span>)}</span> : '—'],
            ]} />
          </InfoCard>

          <InfoCard icon={IndianRupee} title="Proposed fees" tint="from-emerald-500 to-teal-600" className="bg-white shadow-tile ring-0">
            <div className="grid grid-cols-3 gap-2">
              {([['Video', app.fees.video, 'from-blue-50 to-indigo-50 text-indigo-700'], ['Audio', app.fees.audio, 'from-violet-50 to-fuchsia-50 text-fuchsia-700'], ['In-person', app.fees.clinic, 'from-emerald-50 to-teal-50 text-teal-700']] as const).map(([k, v, cls]) => (
                <div key={k} className={cn('rounded-[12px] bg-linear-to-br px-3 py-2.5', cls)}>
                  <p className="text-micro font-semibold tracking-wide uppercase opacity-80">{k}</p>
                  <p className={cn('tnum font-display font-extrabold', v ? 'text-[17px]' : 'text-caption')}>{fee(v)}</p>
                </div>
              ))}
            </div>
          </InfoCard>

          <InfoCard icon={UserRound} title="Contact" tint="from-amber-500 to-orange-600" className="bg-white shadow-tile ring-0">
            <ul className="space-y-2 text-body-sm">
              <li className="flex items-center gap-2.5"><Phone className="size-4 shrink-0 text-ink-300" /><span className="tnum truncate text-ink-800">{app.mobile || '—'}</span></li>
              <li className="flex items-center gap-2.5"><AtSign className="size-4 shrink-0 text-ink-300" /><span className="truncate text-ink-800">{app.email || '—'}</span></li>
              <li className="flex items-center gap-2.5"><MapPin className="size-4 shrink-0 text-ink-300" /><span className="truncate text-ink-800">{app.city || '—'}</span></li>
            </ul>
          </InfoCard>
>>>>>>> 10626d071353502149f7f4b717e8d7049df1624f
        </div>
      </div>
      {decision ? <DecisionDialog app={app} outcome={decision} onClose={() => setDecision(null)} onDecided={reload} /> : null}
    </>
  )
}
