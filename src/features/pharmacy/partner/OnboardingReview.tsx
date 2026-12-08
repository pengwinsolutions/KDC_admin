'use client'
import { BadgeCheck, CheckCircle2, Circle, Clock4, Eye, FileSearch, FileText, Hourglass, MessageSquareWarning, ShieldCheck, Undo2, XCircle } from 'lucide-react'
import { StatusBadge, type Tone } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { LIVE } from '@/lib/api/config'
import { date, dateTime } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { documentFile, type Compliance } from '@/services/pharmacy-partner.service'
import { approveOnboarding, requestOnboardingChanges, type PartnerPharmacy } from '@/services/pharmacy.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { PharmacyStatus } from '@/types'
import { ComplianceChip, openFile, rejectDocumentAction, verifyDocumentAction } from './shared'

const STATUS: Record<PharmacyStatus, { label: string; tone: Tone }> = {
  onboarding: { label: 'Onboarding', tone: 'info' },
  in_review: { label: 'In review', tone: 'pending' },
  active: { label: 'Active', tone: 'success' },
  inactive: { label: 'Inactive', tone: 'neutral' },
}

export const partnerStatusLabel = (s: PharmacyStatus | string) => STATUS[s as PharmacyStatus]?.label ?? s

/** Onboarding / In review / Active / Inactive. */
export function PartnerStatusBadge({ status }: { status: PharmacyStatus | string }) {
  const s = STATUS[status as PharmacyStatus]
  return s ? <StatusBadge label={s.label} tone={s.tone} /> : <StatusBadge status={status} />
}

export const isOnboardingStatus = (s: string) => s === 'onboarding' || s === 'in_review'

const filled = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== ''

/** What the pharmacy has filled in, section by section (the server's checklist keys). */
function checklist(p: PartnerPharmacy, c: Compliance | null) {
  const docsIn = c ? c.requirements.length > 0 && c.requirements.every((r) => !['missing', 'rejected', 'expired'].includes(r.state)) : false
  return [
    { key: 'business', label: 'Business name and legal name', done: filled(p.name) && filled(p.legalName) },
    { key: 'licence', label: 'Drug licence and validity', done: filled(p.licence) && filled(p.dlValidUntil) },
    { key: 'gst', label: 'GSTIN', done: filled(p.gstin) },
    { key: 'pharmacist', label: 'Registered pharmacist', done: filled(p.pharmacistName) && filled(p.pharmacistRegNo) },
    { key: 'contact', label: 'Phone and email', done: filled(p.phone) && filled(p.email) },
    { key: 'address', label: 'Full address with state and PIN code', done: filled(p.addressLine) && filled(p.locality) && filled(p.city) && filled(p.pincode) && filled(p.state) },
    { key: 'location', label: 'Map position and delivery radius', done: filled(p.lat) && filled(p.lng) && Number(p.coverageKm) > 0 },
    { key: 'documents', label: 'Required documents uploaded', done: docsIn },
  ]
}

/**
 * The review panel at the top of a partner's sheet while it is onboarding or in review: progress,
 * what the pharmacy entered, its documents (verify / reject here or on the Documents tab), and
 * "Approve & activate" / "Request changes". The pharmacy enters the details; KDC+ only corrects
 * them through the Edit form.
 */
export function OnboardingReview({ partner: p, compliance, onChanged, onOpenDocuments, onDocumentsChanged }: { partner: PartnerPharmacy; compliance: Compliance | null; onChanged: (p: PartnerPharmacy) => void; onOpenDocuments: () => void; onDocumentsChanged: () => void }) {
  if (!isOnboardingStatus(p.status)) return null
  const canApprove = can('pharmacy.approve')
  const inReview = p.status === 'in_review'
  const items = checklist(p, compliance)
  const done = items.filter((i) => i.done).length
  const required = compliance?.requirements ?? []
  const unverified = required.filter((r) => r.state !== 'verified' && r.state !== 'expiring')
  // The demo has no documents: only the status gates approval there.
  const blocker = !inReview ? 'The pharmacy hasn’t submitted its details yet.' : !LIVE ? null : !compliance ? 'Loading the documents…' : unverified.length ? `Verify the required documents first: ${unverified.map((r) => r.label).join(', ')}.` : null

  const approve = () =>
    confirmAction({
      title: `Approve and activate ${p.name}?`,
      description: 'The store goes live: it can receive orders, and its details and documents count as checked. The pharmacy is told at once.',
      confirmLabel: 'Approve & activate',
      onConfirm: async () => {
        onChanged(await act(() => approveOnboarding(p.id), `${p.name} is active`))
      },
    })
  const requestChanges = () =>
    openForm<{ note: string }>({
      title: 'Request changes',
      description: `${p.name} sees this note in its portal, and can edit and submit again.`,
      fields: [{ name: 'note', label: 'What should they change?', type: 'textarea', required: true, full: true, placeholder: 'e.g. The drug licence number doesn’t match the 20B certificate. Please correct it and upload a clearer copy.', validate: (v) => { const n = String(v ?? '').trim().length; return n < 3 ? 'At least 3 characters.' : n > 500 ? 'At most 500 characters.' : undefined } }],
      submitLabel: 'Send to the pharmacy',
      onSubmit: async (v) => {
        onChanged(await act(() => requestOnboardingChanges(p.id, v.note), 'Changes requested'))
      },
    })

  return (
    <section aria-labelledby="onboarding-review" className="mb-5 overflow-hidden rounded-card bg-white shadow-tile ring-1 ring-ink-100">
      <header className={cn('flex flex-wrap items-center gap-3 border-l-4 px-4 py-3.5', inReview ? 'border-caution-500 bg-gradient-to-r from-caution-50 to-white' : 'border-brand-500 bg-gradient-to-r from-brand-50 to-white')}>
        <span className={cn('grid size-10 shrink-0 place-items-center rounded-tile', inReview ? 'bg-caution-100 text-caution-700' : 'bg-brand-100 text-brand-700')}>{inReview ? <FileSearch className="size-5" /> : <Hourglass className="size-5" />}</span>
        <div className="min-w-0 flex-1">
          <h3 id="onboarding-review" className="font-display text-title-sm font-bold text-ink-900">{inReview ? 'Ready for your review' : 'Waiting for the pharmacy to submit'}</h3>
          <p className="text-caption text-ink-600">
            {inReview ? `Submitted ${dateTime(p.onboardingSubmittedAt)}. Check the details and verify the documents, then approve or ask for changes.` : 'The owner is filling in the store’s details and documents in the Partner portal. You’ll see “In review” once they submit.'}
          </p>
        </div>
        <ProgressRing done={done} total={items.length} />
      </header>

      {p.onboardingNote ? (
        <p className="flex items-start gap-2 border-b border-ink-50 bg-white px-4 py-2 text-caption text-ink-600">
          <MessageSquareWarning className="mt-0.5 size-4 shrink-0 text-caution-600" />
          <span><span className="font-medium text-ink-800">Last note to the pharmacy: </span>{p.onboardingNote}</span>
        </p>
      ) : null}

      <ul className="grid grid-cols-1 gap-2 border-t border-ink-100 px-4 py-4 sm:grid-cols-2">
        {items.map((i) => (
          <li key={i.key} className={cn('flex items-center gap-2.5 rounded-tile px-3 py-2 text-body-sm ring-1', i.done ? 'bg-vital-50/50 text-ink-800 ring-vital-100' : 'bg-ink-50/60 text-ink-500 ring-ink-100')}>
            {i.done ? <CheckCircle2 className="size-4 shrink-0 text-vital-600" aria-label="Done" /> : <Circle className="size-4 shrink-0 text-ink-300" aria-label="Missing" />}
            {i.label}
          </li>
        ))}
      </ul>

      <div className="border-t border-ink-100 px-4 py-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-[11px] font-semibold uppercase tracking-[.06em] text-ink-400">Required documents</h4>
          <Button variant="ghost" size="sm" onClick={onOpenDocuments}><ShieldCheck />All documents</Button>
        </div>
        {!LIVE ? (
          <p className="text-caption text-ink-400">Documents need the KDC+ server.</p>
        ) : !compliance ? (
          <p className="text-caption text-ink-400">Loading the documents…</p>
        ) : !required.length ? (
          <p className="text-caption text-ink-400">No required documents listed.</p>
        ) : (
          <ul className="space-y-2">
            {required.map((r) => {
              const d = r.document
              return (
                <li key={r.type} className="flex flex-wrap items-center gap-3 rounded-tile px-3 py-2.5 ring-1 ring-ink-100 transition-colors hover:bg-ink-50/50">
                  <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-brand-50 text-brand-600"><FileText className="size-4" aria-hidden /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-body-sm font-medium text-ink-800">{r.label}</p>
                    <p className="tnum truncate text-caption text-ink-400">{d ? [d.number, d.validUntil ? `valid until ${date(d.validUntil)}` : null].filter(Boolean).join(' · ') || 'Uploaded' : 'Not uploaded yet'}</p>
                  </div>
                  <ComplianceChip state={r.state} doc={d} />
                  {d?.file ? <Button size="sm" variant="ghost" onClick={() => void openFile(() => documentFile(d.id))} aria-label={`View ${r.label}`}><Eye /></Button> : null}
                  {d && d.status === 'pending' && canApprove ? (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => rejectDocumentAction(d, onDocumentsChanged)}><XCircle />Reject</Button>
                      <Button size="sm" variant="secondary" onClick={() => verifyDocumentAction(d, onDocumentsChanged)}><BadgeCheck />Verify</Button>
                    </>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {canApprove ? (
        <footer className="flex flex-wrap items-center gap-2 border-t border-ink-100 bg-ink-50/50 px-4 py-3">
          <p className="mr-auto flex min-w-0 items-start gap-1.5 text-caption text-ink-500">
            {blocker ? <><Clock4 className="mt-0.5 size-3.5 shrink-0" />{blocker}</> : <><CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-vital-600" />Everything required is verified.</>}
          </p>
          <Button variant="secondary" onClick={requestChanges} disabled={!inReview} title={!inReview ? 'Available once the pharmacy submits' : undefined}><Undo2 />Request changes</Button>
          <Button onClick={approve} disabled={Boolean(blocker)} title={blocker ?? undefined}><BadgeCheck />Approve &amp; activate</Button>
        </footer>
      ) : (
        <p className="border-t border-ink-100 bg-ink-50/50 px-4 py-2.5 text-caption text-ink-500">Approving needs the Pharmacy approve permission.</p>
      )}
    </section>
  )
}

/** "8 of 8" as a ring. */
function ProgressRing({ done, total }: { done: number; total: number }) {
  const r = 18
  const c = 2 * Math.PI * r
  const full = done === total
  return (
    <span className="relative grid size-12 shrink-0 place-items-center" role="img" aria-label={`${done} of ${total} done`}>
      <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="22" cy="22" r={r} fill="none" strokeWidth="4" className="stroke-ink-100" />
        <circle cx="22" cy="22" r={r} fill="none" strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - done / Math.max(1, total))} className={cn('transition-all', full ? 'stroke-vital-600' : 'stroke-brand-600')} />
      </svg>
      <span className="tnum text-[11px] font-bold text-ink-800">{done}/{total}</span>
    </span>
  )
}
