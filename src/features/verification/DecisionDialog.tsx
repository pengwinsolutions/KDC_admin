'use client'
import { useState } from 'react'
import { CheckCircle2, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Label, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { plainOpts } from '@/lib/options'
import { act } from '@/lib/task'
import { decideApplication, outstandingChecks } from '@/services/verification.service'
import type { DoctorApplication } from '@/types'

const REJECT_REASONS = ['Registration could not be verified with the council', 'Qualification certificate invalid', 'Identity document mismatch', 'Incomplete documentation after reminders', 'Other']
const APPROVE_REASONS = ['All credentials verified', 'Verified with senior reviewer sign-off']

interface Props {
  app: DoctorApplication
  outcome: 'approved' | 'rejected'
  onClose: () => void
  onDecided: () => void
}

/** Two steps on purpose: choose a reason, then confirm. An approval takes a doctor live. */
export function DecisionDialog({ app, outcome, onClose, onDecided }: Props) {
  const reasons = outcome === 'approved' ? APPROVE_REASONS : REJECT_REASONS
  const [reason, setReason] = useState(outcome === 'approved' ? APPROVE_REASONS[0] : '')
  const [note, setNote] = useState('')
  const [step, setStep] = useState<1 | 2>(1)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const blockers = outcome === 'approved' ? outstandingChecks(app) : []
  const noteRequired = reason === 'Other'

  function next() {
    if (!reason) return setError('Choose a reason.')
    if (noteRequired && !note.trim()) return setError('Add a note explaining the reason.')
    setError('')
    setStep(2)
  }

  async function confirm() {
    setBusy(true)
    try {
      await act(() => decideApplication(app.id, { outcome, reason, note: note.trim() || undefined }), outcome === 'approved' ? `${app.name} approved and now live` : `${app.name} rejected`)
      onDecided()
      onClose()
    } catch {
      setBusy(false)
    }
  }

  const approving = outcome === 'approved'
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`${approving ? 'Approve' : 'Reject'} ${app.name}`} description={`${app.specialty} · ${app.regNo}`} className="max-w-md">
        {step === 1 ? (
          <>
            <DialogBody>
              {blockers.length ? (
                <div className="mb-3 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">
                  <p className="font-medium">This application can’t be approved yet:</p>
                  <ul className="mt-1 list-disc pl-4">{blockers.map((b) => <li key={b}>{b}</li>)}</ul>
                </div>
              ) : null}
              <Label htmlFor="decision-reason">Reason <span className="text-critical-600">*</span></Label>
              <Select id="decision-reason" value={reason} onValueChange={setReason} options={plainOpts(reasons)} placeholder="Select a reason" />
              <Label htmlFor="decision-note" className="mt-3">Note {noteRequired ? <span className="text-critical-600">*</span> : <span className="text-ink-300">(optional)</span>}</Label>
              <Textarea id="decision-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Internal note for the record (not sent to the doctor)" />
              {error ? <p className="mt-1 text-caption text-critical-700">{error}</p> : null}
            </DialogBody>
            <DialogFooter>
              <Button variant="secondary" onClick={onClose}>Cancel</Button>
              <Button variant={approving ? 'primary' : 'destructive'} onClick={next} disabled={blockers.length > 0}>Continue</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogBody>
              <div className="flex gap-3 rounded-tile bg-ink-50 p-3.5">
                {approving ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-vital-600" /> : <XCircle className="mt-0.5 size-5 shrink-0 text-critical-600" />}
                <div className="text-body-sm text-ink-700">
                  <p className="font-medium text-ink-900">{approving ? `${app.name} will go live immediately.` : `${app.name}’s application will be closed.`}</p>
                  <p className="mt-1">Reason: {reason}{note.trim() ? ` — ${note.trim()}` : ''}</p>
                  <p className="mt-1 text-ink-500">{approving ? 'They will be added to the doctor directory and notified by email.' : 'The applicant will be notified by email. This decision cannot be undone from here.'}</p>
                </div>
              </div>
            </DialogBody>
            <DialogFooter>
              <Button variant="secondary" onClick={() => setStep(1)} disabled={busy}>Back</Button>
              <Button variant={approving ? 'success' : 'destructive'} onClick={confirm} disabled={busy}>{busy ? 'Saving…' : approving ? 'Confirm approval' : 'Confirm rejection'}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
