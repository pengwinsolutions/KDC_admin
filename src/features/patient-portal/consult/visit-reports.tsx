'use client'
/**
 * Reports for the doctor (the app's visit-reports.tsx): recent results, scans or old prescriptions
 * shared for one visit. Chosen on the booking summary (uploaded once the booking is confirmed) or
 * added on the appointment until the consultation ends; the patient sees when the doctor opened each.
 */
import { useCallback, useEffect, useState } from 'react'
import { Check, Eye, FileText, Plus, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { date } from '@/lib/format'
import { listDocuments } from '@/services/portal/patient-account'
import { listVisitDocuments, shareWithVisit, unshareFromVisit, type ReportChoice, type VisitDocument, type VisitDocuments } from '@/services/portal/patient-consult'
import { UploadBody, openDocument } from '../account/RecordsScreen'
import { ConfirmDialog } from '../common'
import { CardSkeleton, Section } from '../ui/premium'
import { addPendingReport, clearPendingReports, removePendingReport, usePendingReports } from './pending-reports'

const MAX_REPORTS = 10

function Row({ title, sub, onOpen, onRemove }: { title: string; sub: React.ReactNode; onOpen?: () => void; onRemove?: () => void }) {
  const text = (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-white text-brand-600"><FileText className="size-4" aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body-sm font-semibold text-ink-900">{title}</span>
        <span className="block truncate text-caption text-ink-500">{sub}</span>
      </span>
    </>
  )
  return (
    <li className="flex items-center gap-2 rounded-tile bg-ink-50/70 px-3 py-2.5">
      {onOpen ? <button type="button" onClick={onOpen} aria-label={`Open ${title}`} className="flex min-w-0 flex-1 items-center gap-3 text-left">{text}</button> : <div className="flex min-w-0 flex-1 items-center gap-3">{text}</div>}
      {onRemove ? <Button variant="ghost" size="icon-sm" aria-label={`Remove ${title}`} onClick={onRemove}><Trash2 /></Button> : null}
    </li>
  )
}

/** A new file, or one already in this person's health records. */
function AddReport({ open, onClose, memberId, added, note, action, onChoose }: { open: boolean; onClose: () => void; memberId: number; added: number[]; note: string; action: string; onChoose: (r: ReportChoice) => Promise<void> }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      {open ? (
        <UploadBody members={[]} memberId={memberId} onClose={onClose} onDone={onClose} title="Add a report" description={note} action={action} save={(file, meta) => onChoose({ file, ...meta })}>
          <FromRecords memberId={memberId} added={added} onChoose={onChoose} onDone={onClose} />
        </UploadBody>
      ) : null}
    </Dialog>
  )
}

function FromRecords({ memberId, added, onChoose, onDone }: { memberId: number; added: number[]; onChoose: (r: ReportChoice) => Promise<void>; onDone: () => void }) {
  const fetchDocs = useCallback(() => listDocuments(memberId), [memberId])
  const docs = useResource(fetchDocs, String(memberId)).data?.rows ?? []
  const [busy, setBusy] = useState<number | null>(null)
  if (!docs.length) return null
  const choose = async (d: (typeof docs)[number]) => {
    setBusy(d.id)
    try {
      await onChoose({ documentId: d.id, title: d.title, kind: d.kind })
      onDone()
    } catch (e) {
      toast.error(errorText(e))
      setBusy(null)
    }
  }
  return (
    <div>
      <p className="mb-1.5 text-body-sm font-medium text-ink-700">From your health records</p>
      <ul className="max-h-44 space-y-1.5 overflow-y-auto">
        {docs.map((d) => {
          const already = added.includes(d.id)
          return (
            <li key={d.id}>
              <button type="button" disabled={already || busy !== null} onClick={() => void choose(d)} className="flex w-full items-center gap-3 rounded-tile px-3 py-2 text-left ring-1 ring-ink-100 ring-inset hover:bg-brand-50/40 focus-visible:outline-2 focus-visible:outline-brand-600 disabled:opacity-60">
                <FileText className="size-4 shrink-0 text-ink-400" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-body-sm font-semibold text-ink-900">{d.title}</span>
                <span className="inline-flex shrink-0 items-center gap-1 text-caption text-ink-400">{already ? <><Check className="size-3.5" aria-hidden />Added</> : busy === d.id ? 'Adding…' : date(d.createdAt)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-body-sm font-medium text-ink-700">Or upload a new one</p>
    </div>
  )
}

/** Nothing on a closed visit that never had any. */
function VisitReportsCard({ code, memberId, doctorName }: { code: string; memberId: number; doctorName: string }) {
  const fetchDocs = useCallback(() => listVisitDocuments(code), [code])
  const res = useResource(fetchDocs, code)
  const [saved, setSaved] = useState<VisitDocuments | null>(null)
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<VisitDocument | null>(null)
  const data = saved ?? res.data
  if (!data && res.loading) return <CardSkeleton rows={2} />
  if (!data) return res.error ? <Section title="Reports for your doctor"><p className="text-body-sm text-critical-700" role="alert">{res.error} <button type="button" className="font-semibold underline" onClick={res.reload}>Try again</button></p></Section> : null
  if (!data.canEdit && !data.documents.length) return null
  const full = data.documents.length >= data.max
  return (
    <Section
      title="Reports for your doctor"
      description={data.canEdit ? `Share recent test results, scans or old prescriptions so ${doctorName} can review them before your consultation.` : 'Shared for this consultation.'}
      action={data.documents.length ? <span className="tnum text-caption text-ink-400">{data.documents.length}/{data.max}</span> : undefined}
    >
      {data.documents.length ? (
        <ul className="mb-3 space-y-2">
          {data.documents.map((d) => (
            <Row
              key={d.id}
              title={d.title}
              sub={d.viewedAt ? <span className="inline-flex items-center gap-1 font-semibold text-vital-700"><Eye className="size-3" aria-hidden />Seen by the doctor</span> : `Added ${date(d.sharedAt)} · not opened yet`}
              onOpen={() => void openDocument(d)}
              onRemove={data.canEdit ? () => setRemoving(d) : undefined}
            />
          ))}
        </ul>
      ) : null}
      {data.canEdit ? (
        <Button variant="secondary" className="w-full" disabled={full} onClick={() => setAdding(true)}>
          <Plus />
          {full ? `Up to ${data.max} reports` : data.documents.length ? 'Add another report' : 'Upload reports'}
        </Button>
      ) : null}
      <AddReport
        open={adding}
        onClose={() => setAdding(false)}
        memberId={memberId}
        added={data.documents.map((d) => d.id)}
        note={`Only ${doctorName} sees reports shared for this appointment. New files are also saved in your health records.`}
        action="Share with doctor"
        onChoose={async (r) => {
          setSaved(await shareWithVisit(code, r))
          toast.success('Report shared with your doctor', { description: r.title })
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="Remove from this appointment?"
        body={removing ? `The doctor won’t see “${removing.title}” for this appointment any more. It stays in your health records.` : null}
        confirmLabel="Remove"
        cancelLabel="Keep it"
        onConfirm={async () => {
          if (!removing) return
          try {
            setSaved(await unshareFromVisit(code, removing.id))
            toast.success('Report removed from this appointment')
            setRemoving(null)
          } catch (e) {
            toast.error(errorText(e))
          }
        }}
      />
    </Section>
  )
}

/** Booking summary → "Reports for the doctor (optional)". */
export function PendingReportsCard({ bookingFor, memberId, doctorName }: { bookingFor: string; memberId: number; doctorName: string }) {
  const state = usePendingReports()
  const items = state.for === bookingFor ? state.items : []
  const [adding, setAdding] = useState(false)
  const full = items.length >= MAX_REPORTS
  return (
    <Section title="Reports for the doctor" description={`Optional. Recent test results, scans or old prescriptions, shared with ${doctorName} once your booking is confirmed.`}>
      {items.length ? (
        <ul className="mb-3 space-y-2">
          {items.map((r, i) => <Row key={`${i}-${r.title}`} title={r.title} sub={'file' in r ? 'Uploads after booking' : 'From your records'} onRemove={() => removePendingReport(r)} />)}
        </ul>
      ) : null}
      <Button variant="secondary" className="w-full" disabled={full} onClick={() => setAdding(true)}>
        <Plus />
        {full ? `Up to ${MAX_REPORTS} reports` : items.length ? 'Add another report' : 'Add reports'}
      </Button>
      <AddReport
        open={adding}
        onClose={() => setAdding(false)}
        memberId={memberId}
        added={items.flatMap((r) => ('documentId' in r ? [r.documentId] : []))}
        note="Uploaded and shared with the doctor once your booking is confirmed."
        action="Add to booking"
        onChoose={async (r) => addPendingReport(bookingFor, r)}
      />
    </Section>
  )
}

/**
 * The appointment's reports; on a booking just confirmed, what was chosen on the summary is sent first
 * (`bookingFor`). Progress is in the store, so moving from the ticket to the appointment keeps it.
 */
export function VisitReports({ code, memberId, bookingFor, doctorName }: { code: string; memberId: number; bookingFor?: string; doctorName: string }) {
  const sending = usePendingReports((s) => (s.sending?.code === code ? s.sending : null))
  useEffect(() => {
    if (bookingFor) void sendPending(code, bookingFor)
  }, [code, bookingFor])
  if (sending)
    return (
      <Section title="Sharing your reports…">
        <p className="flex items-center gap-2 text-body-sm text-ink-500" role="status"><Upload className="size-4 text-brand-600" aria-hidden />{sending.done} of {sending.total} uploaded. Keep this page open for a moment.</p>
      </Section>
    )
  return <VisitReportsCard code={code} memberId={memberId} doctorName={doctorName} />
}

async function sendPending(code: string, bookingFor: string) {
  const { for: f, items } = usePendingReports.getState()
  if (f !== bookingFor || !items.length) return
  clearPendingReports()
  let failed = 0
  for (const [i, r] of items.entries()) {
    usePendingReports.setState({ sending: { code, done: i, total: items.length } })
    await shareWithVisit(code, r).catch(() => failed++)
  }
  usePendingReports.setState({ sending: null })
  if (failed) toast.error(`${failed} report${failed === 1 ? '' : 's'} couldn’t be uploaded`, { description: 'Add them again on the appointment.' })
  else toast.success(`Report${items.length === 1 ? '' : 's'} shared with your doctor`)
}
