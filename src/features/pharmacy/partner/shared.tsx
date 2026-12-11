'use client'
import { AlertTriangle, CheckCircle2, Clock4, FileWarning, PauseCircle, ShieldAlert, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { errorText } from '@/lib/api/errors'
import { date, dateTime, time } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { approveChange, rejectChange, rejectDocument, verifyDocument, type ChangeRequest, type ComplianceState, type PharmacyDocument, type StoreStatus } from '@/services/pharmacy-partner.service'
import { confirmAction, openForm } from '@/store/overlay.store'

/* ---------------------------------------------------------------- chips */

export type ChipTone = 'ok' | 'warn' | 'bad' | 'info' | 'muted'
const CHIP: Record<ChipTone, string> = {
  ok: 'bg-vital-50 text-vital-700 ring-vital-200',
  warn: 'bg-caution-50 text-caution-700 ring-caution-200',
  bad: 'bg-critical-50 text-critical-700 ring-critical-200',
  info: 'bg-brand-50 text-brand-700 ring-brand-200',
  muted: 'bg-ink-50 text-ink-600 ring-ink-100',
}

export function Chip({ tone, icon: Icon, children, title, className }: { tone: ChipTone; icon?: React.ComponentType<{ className?: string }>; children: React.ReactNode; title?: string; className?: string }) {
  return (
    <span title={title} className={cn('inline-flex h-6 items-center gap-1 rounded-chip px-2 text-caption font-medium whitespace-nowrap ring-1 ring-inset', CHIP[tone], className)}>
      {Icon ? <Icon className="size-3.5" /> : null}
      {children}
    </span>
  )
}

/** "9:00 AM" from "09:00" (and "24:00" as midnight). */
export function clock(hhmm: string) {
  if (hhmm === '24:00') return 'Midnight'
  const [h, m] = hhmm.split(':').map(Number)
  const ap = h >= 12 ? 'PM' : 'AM'
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${ap}`
}

/** The header pill: Open now / Closed (opens …) / Paused until … / On compliance hold / Holiday. */
export function storeStatusChip(s: StoreStatus, active = true): { tone: ChipTone; label: string; icon: React.ComponentType<{ className?: string }> } {
  if (!active) return { tone: 'muted', label: 'Inactive', icon: XCircle }
  if (s.complianceHold) return { tone: 'bad', label: 'On compliance hold', icon: ShieldAlert }
  if (s.pause) return { tone: 'warn', label: s.pause.until ? `Paused until ${dateTime(s.pause.until)}` : 'Paused', icon: PauseCircle }
  if (s.holidayToday) return { tone: 'warn', label: `Holiday today${s.holidayToday.reason ? `: ${s.holidayToday.reason}` : ''}`, icon: Clock4 }
  if (s.openNow) return { tone: 'ok', label: s.hoursConfigured ? 'Open now' : 'Open (no hours set)', icon: CheckCircle2 }
  return { tone: 'muted', label: s.nextOpensAt ? `Closed · opens ${sameDay(s.nextOpensAt) ? time(s.nextOpensAt) : dateTime(s.nextOpensAt)}` : 'Closed', icon: Clock4 }
}

const sameDay = (iso: string) => new Date(iso).toDateString() === new Date().toDateString()

export function StoreStatusPill({ status, active }: { status: StoreStatus; active?: boolean }) {
  const c = storeStatusChip(status, active)
  return <Chip tone={c.tone} icon={c.icon}>{c.label}</Chip>
}

export const COMPLIANCE_CHIP: Record<ComplianceState, { tone: ChipTone; label: string; icon: React.ComponentType<{ className?: string }> }> = {
  missing: { tone: 'muted', label: 'Missing', icon: FileWarning },
  pending: { tone: 'info', label: 'Waiting for review', icon: Clock4 },
  rejected: { tone: 'bad', label: 'Rejected', icon: XCircle },
  verified: { tone: 'ok', label: 'Verified', icon: CheckCircle2 },
  expiring: { tone: 'warn', label: 'Expiring', icon: AlertTriangle },
  expired: { tone: 'bad', label: 'Expired', icon: AlertTriangle },
}

export function ComplianceChip({ state, doc }: { state: ComplianceState; doc?: PharmacyDocument | null }) {
  const c = COMPLIANCE_CHIP[state]
  const days = doc?.expiry?.daysLeft
  const label = state === 'expiring' && days !== undefined ? `Expires in ${days} day${days === 1 ? '' : 's'}` : state === 'expired' && doc?.validUntil ? `Expired ${date(doc.validUntil)}` : c.label
  return <Chip tone={c.tone} icon={c.icon} title={state === 'rejected' ? (doc?.review?.note ?? undefined) : undefined}>{label}</Chip>
}

/** A document's own status chip (pending / verified / rejected), with its expiry when verified. */
export function DocumentChip({ doc }: { doc: PharmacyDocument }) {
  if (!doc.current && doc.supersededAt) return <Chip tone="muted">Replaced</Chip>
  if (doc.status === 'pending') return <Chip tone="info" icon={Clock4}>Waiting for review</Chip>
  if (doc.status === 'rejected') return <Chip tone="bad" icon={XCircle} title={doc.review?.note ?? undefined}>Rejected</Chip>
  if (doc.expiry?.state === 'expired') return <Chip tone="bad" icon={AlertTriangle}>Expired</Chip>
  if (doc.expiry?.state === 'expiring') return <Chip tone="warn" icon={AlertTriangle}>Expires in {doc.expiry.daysLeft} d</Chip>
  return <Chip tone="ok" icon={CheckCircle2}>Verified</Chip>
}

/* ---------------------------------------------------------------- files */

/** Opens a document from the server in a new tab (a blob URL; the server needs the token). */
export async function openFile(load: () => Promise<{ blob: Blob; name: string | null }>) {
  // Opened first, so the browser doesn't block it as a pop-up.
  const w = window.open('', '_blank')
  if (w) w.opener = null // the new tab can't reach back into this one
  try {
    const { blob } = await load()
    const url = URL.createObjectURL(blob)
    if (w) w.location.href = url
    else window.location.assign(url)
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    w?.close()
    toast.error(errorText(e))
  }
}

/* ---------------------------------------------------------------- review actions (pharmacy.approve) */

const noteRule = (v: unknown) => {
  const t = String(v ?? '').trim()
  return t.length < 3 ? 'At least 3 characters.' : t.length > 255 ? 'At most 255 characters.' : undefined
}

export function verifyDocumentAction(doc: PharmacyDocument, done: () => void) {
  const what = doc.type === 'drug_licence_20b' || doc.type === 'drug_licence_21b' ? ' The pharmacy’s drug licence validity moves to the earliest valid-until of its verified 20B and 21B, and any compliance hold lifts.' : doc.type === 'pharmacist_registration' ? ` ${doc.staff?.name ?? 'The pharmacist'}’s registration number and validity are updated (prescription checks use them).` : ''
  openForm<{ note: string }>({
    title: `Verify ${doc.label}?`,
    description: `${doc.pharmacy?.name ? `${doc.pharmacy.name}: ` : ''}${doc.number ? `No. ${doc.number}` : 'No number'}${doc.validUntil ? `, valid until ${date(doc.validUntil)}` : ''}. Check the file matches.${what} Older copies are superseded.`,
    fields: [{ name: 'note', label: 'Note (optional)', type: 'textarea', full: true, validate: (v) => (String(v ?? '').trim() ? noteRule(v) : undefined) }],
    submitLabel: 'Verify document',
    onSubmit: async (v) => {
      await act(() => verifyDocument(doc.id, v.note), 'Document verified')
      done()
    },
  })
}

export function rejectDocumentAction(doc: PharmacyDocument, done: () => void) {
  confirmAction({
    title: `Reject ${doc.label}?`,
    description: `${doc.pharmacy?.name ?? 'The pharmacy'} is told why and can upload a new copy.${doc.status === 'verified' ? '' : ''}`,
    confirmLabel: 'Reject document',
    destructive: true,
    reason: { label: 'Why is it rejected?', placeholder: 'e.g. The licence number doesn’t match the file' },
    onConfirm: async (note) => {
      if (noteRule(note)) {
        toast.error('Say why, in at least 3 characters.')
        throw new Error('note')
      }
      await act(() => rejectDocument(doc.id, note), 'Document rejected')
      done()
    },
  })
}

/** "Licence no.: TS/1 → TS/2" lines for a change request. */
export function changeLines(c: ChangeRequest): { key: string; from: string | null; to: string | null }[] {
  const keys = Array.from(new Set([...Object.keys(c.newValue), ...Object.keys(c.oldValue)]))
  return keys.map((k) => ({ key: k, from: c.oldValue[k] ?? null, to: c.newValue[k] ?? null }))
}

export const FIELD_LABEL: Record<string, string> = {
  licenceNo: 'Drug licence no.',
  gstin: 'GSTIN',
  pharmacistName: 'Pharmacist',
  pharmacistRegNo: 'Pharmacist reg. no.',
  addressLine: 'Address',
  locality: 'Locality',
  city: 'City',
  pincode: 'PIN code',
  state: 'State',
  legalName: 'Legal name',
}

export function ChangeDiff({ change }: { change: ChangeRequest }) {
  return (
    <dl className="space-y-1">
      {changeLines(change).map((l) => (
        <div key={l.key} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-2 text-body-sm">
          <dt className="truncate text-ink-500">{FIELD_LABEL[l.key] ?? l.key}</dt>
          <dd className="min-w-0">
            <span className={cn('break-words', l.from !== l.to ? 'text-ink-400 line-through decoration-ink-300' : 'text-ink-700')}>{l.from ?? '—'}</span>
            {l.from !== l.to ? (
              <>
                <span className="px-1.5 text-ink-300" aria-label="changes to">→</span>
                <span className="font-medium break-words text-ink-900">{l.to ?? '—'}</span>
              </>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function approveChangeAction(c: ChangeRequest, done: () => void) {
  openForm<{ note: string }>({
    title: `Approve the ${c.label.toLowerCase()} change?`,
    description: `${c.pharmacy?.name ?? 'The pharmacy'}’s ${changeLines(c).filter((l) => l.from !== l.to).map((l) => `${FIELD_LABEL[l.key] ?? l.key} becomes “${l.to ?? '—'}”`).join('; ')}. It applies at once (invoices from now on) and the pharmacy is told.`,
    fields: [{ name: 'note', label: 'Note (optional)', type: 'textarea', full: true, validate: (v) => (String(v ?? '').trim() ? noteRule(v) : undefined) }],
    submitLabel: 'Approve change',
    onSubmit: async (v) => {
      await act(() => approveChange(c.id, v.note), 'Change approved')
      done()
    },
  })
}

export function rejectChangeAction(c: ChangeRequest, done: () => void) {
  confirmAction({
    title: `Reject the ${c.label.toLowerCase()} change?`,
    description: `${c.pharmacy?.name ?? 'The pharmacy'} keeps its current details and is told why.`,
    confirmLabel: 'Reject change',
    destructive: true,
    reason: { label: 'Why is it rejected?', placeholder: 'e.g. The attached certificate shows a different GSTIN' },
    onConfirm: async (note) => {
      if (noteRule(note)) {
        toast.error('Say why, in at least 3 characters.')
        throw new Error('note')
      }
      await act(() => rejectChange(c.id, note), 'Change rejected')
      done()
    },
  })
}
