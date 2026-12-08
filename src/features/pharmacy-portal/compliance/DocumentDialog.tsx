'use client'
import { useState } from 'react'
import { toast } from 'sonner'
import { Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { errorText } from '@/lib/api/errors'
import { date } from '@/lib/format'
import { DOCUMENT_LABEL, DOCUMENT_TYPES, NEEDS_NUMBER, NO_EXPIRY, replaceDocument, uploadDocument, type DocumentInput, type DocumentType } from '@/services/portal/compliance'
import { uploadPharmacyDocument } from '@/services/portal/settings'
import { Callout, FieldError, fieldErrors, FilePicker, todayIso } from '../settings/shared'

/** The parts of a document the dialog needs (the portal's and the admin console's both fit). */
export interface DialogDocument {
  id: number
  type: DocumentType
  label: string
  number: string | null
  validUntil: string | null
  status: 'pending' | 'verified' | 'rejected'
  staff: { staffId: number; name: string | null } | null
}

/** What the dialog is for: a new document (type fixed or chosen), or the renewal of one. */
export type DocumentIntent = { mode: 'upload'; type?: DocumentType; staffId?: number } | { mode: 'replace'; document: DialogDocument }

/**
 * Where the dialog sends the file and the document: the portal's own endpoints by default;
 * the admin console passes the /admin/pharmacies/:code ones (`kdc`), and `canVerify`
 * (pharmacy.approve) offers verifying at once.
 */
export interface DocumentSubmitter {
  uploadFile: (file: File) => Promise<{ id: number }>
  upload: (input: DocumentInput & { verify?: boolean }) => Promise<unknown>
  replace: (id: number, input: Omit<DocumentInput, 'type' | 'staffId'> & { verify?: boolean }) => Promise<unknown>
  kdc?: boolean
  canVerify?: boolean
}

const PORTAL: DocumentSubmitter = { uploadFile: uploadPharmacyDocument, upload: uploadDocument, replace: replaceDocument }

const NUMBER_HINT: Partial<Record<DocumentType, string>> = {
  drug_licence_20b: 'e.g. TS/HYD/20B-12345',
  drug_licence_21b: 'e.g. TS/HYD/21B-12345',
  gst_certificate: 'The 15-character GSTIN',
  pharmacist_registration: 'e.g. TSPC/12345',
  fssai: '14-digit licence number',
}

type FormProps = { intent: DocumentIntent; pharmacists: { staffId: number; name: string | null }[]; onClose: () => void; onDone: () => void; submitter?: DocumentSubmitter }

export function DocumentDialog({ intent, ...rest }: Omit<FormProps, 'intent'> & { intent: DocumentIntent | null }) {
  return (
    <Dialog open={intent !== null} onOpenChange={(o) => !o && rest.onClose()}>
      {intent ? <DocumentForm key={intent.mode === 'replace' ? `r${intent.document.id}` : `u${intent.type ?? ''}${intent.staffId ?? ''}`} intent={intent} {...rest} /> : null}
    </Dialog>
  )
}

function DocumentForm({ intent, pharmacists, onClose, onDone, submitter = PORTAL }: FormProps) {
  const kdc = Boolean(submitter.kdc)
  const old = intent.mode === 'replace' ? intent.document : null
  const [type, setType] = useState<DocumentType | ''>(old?.type ?? (intent.mode === 'upload' ? (intent.type ?? '') : ''))
  const [staffId, setStaffId] = useState(old?.staff?.staffId ? String(old.staff.staffId) : intent.mode === 'upload' && intent.staffId ? String(intent.staffId) : '')
  const [number, setNumber] = useState(old?.number ?? '')
  const [validFrom, setValidFrom] = useState('')
  const [validUntil, setValidUntil] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<null | 'upload' | 'save'>(null)
  const [verify, setVerify] = useState(false)
  // The file already sent (POST /files), so a retry after a validation error doesn't upload it again.
  const [sent, setSent] = useState<{ file: File; id: number } | null>(null)
  const fixedType = Boolean(old) || (intent.mode === 'upload' && Boolean(intent.type))
  const t = type || null
  const needsNumber = t ? NEEDS_NUMBER.includes(t) : false
  const needsUntil = t ? !NO_EXPIRY.includes(t) : false
  const isReg = t === 'pharmacist_registration'

  const submit = async () => {
    const e: Record<string, string> = {}
    const today = todayIso()
    if (!t) e.type = 'Choose the document type.'
    if (needsNumber && !number.trim()) e.number = 'Enter the number on the document.'
    if (number.trim() && number.trim().length < 2) e.number = 'At least 2 characters.'
    if (needsUntil && !validUntil) e.validUntil = 'Enter the valid-until date.'
    if (validUntil && validUntil < today) e.validUntil = 'This date has passed: upload the renewed document.'
    if (validFrom && validUntil && validFrom > validUntil) e.validFrom = 'Valid from is after valid until.'
    if (isReg && !old && !staffId) e.staffId = 'Choose whose registration this is.'
    if (!file) e.file = 'Attach the document (PDF, JPG or PNG).'
    setErrors(e)
    if (Object.keys(e).length || !t || !file) return
    try {
      let fileId = sent?.file === file ? sent.id : null
      if (fileId === null) {
        setBusy('upload')
        fileId = (await submitter.uploadFile(file)).id
        setSent({ file, id: fileId })
      }
      setBusy('save')
      const body = { fileId, ...(number.trim() ? { number: number.trim() } : {}), ...(validFrom ? { validFrom } : {}), ...(validUntil ? { validUntil } : {}), ...(verify ? { verify: true } : {}) }
      if (old) await submitter.replace(old.id, body)
      else await submitter.upload({ type: t, ...body, ...(isReg ? { staffId: Number(staffId) } : {}) })
      toast.success(verify ? `${DOCUMENT_LABEL[t]} uploaded and verified` : kdc ? `${DOCUMENT_LABEL[t]} uploaded: waiting for verification` : `${DOCUMENT_LABEL[t]} uploaded: KDC+ will verify it`)
      onDone()
      onClose()
    } catch (err) {
      const f = fieldErrors(err)
      // A file already used (or gone) can't be attached again: send it afresh next time.
      if (f.fileId) setSent(null)
      setErrors(Object.keys(f).length ? { ...f, ...(f.fileId ? { file: f.fileId } : {}) } : { _: errorText(err) })
    } finally {
      setBusy(null)
    }
  }

  return (
    <DialogContent
      title={old ? `Replace: ${old.label || DOCUMENT_LABEL[old.type]}` : t && fixedType ? `Upload ${DOCUMENT_LABEL[t].toLowerCase()}` : 'Upload a document'}
      description={
        kdc
          ? old
            ? old.status === 'verified'
              ? 'Uploaded for the pharmacy. The current copy stays in force until this one is verified.'
              : 'Uploaded for the pharmacy; this copy replaces the one on file.'
            : 'Uploaded for the pharmacy. It counts once verified; the pharmacy sees it in its portal.'
          : old
            ? old.status === 'verified'
              ? 'The current copy stays in force until KDC+ verifies this one.'
              : 'This copy replaces the one waiting for review.'
            : 'KDC+ checks every document before it counts. You’ll be notified when it’s verified.'
      }
      className="max-w-xl"
    >
      <DialogBody className="space-y-4">
        {errors._ ? <Callout tone="danger">{errors._}</Callout> : null}
        {old ? (
          <div className="rounded-tile bg-ink-50/70 px-3 py-2 text-caption text-ink-500 ring-1 ring-inset ring-ink-100">
            Current: <span className="tnum font-medium text-ink-700">{old.number ?? 'no number'}</span>
            {old.validUntil ? <> · valid until <span className="tnum">{date(old.validUntil)}</span></> : null}
            {old.staff?.name ? <> · {old.staff.name}</> : null}
          </div>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          {!fixedType ? (
            <div className="sm:col-span-2">
              <Label htmlFor="doc-type">Document <span className="text-critical-600">*</span></Label>
              <Select id="doc-type" value={type} onValueChange={(v) => setType(v as DocumentType)} options={DOCUMENT_TYPES.map((x) => ({ value: x, label: DOCUMENT_LABEL[x] }))} placeholder="Choose the document" invalid={Boolean(errors.type)} />
              <FieldError>{errors.type}</FieldError>
            </div>
          ) : null}
          {isReg && !old ? (
            <div className="sm:col-span-2">
              <Label htmlFor="doc-staff">Pharmacist <span className="text-critical-600">*</span></Label>
              {pharmacists.length ? (
                <Select id="doc-staff" value={staffId} onValueChange={setStaffId} options={pharmacists.map((p) => ({ value: String(p.staffId), label: p.name ?? `Staff ${p.staffId}` }))} placeholder="Whose registration" invalid={Boolean(errors.staffId)} />
              ) : (
                <p className="rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700">{kdc ? 'No pharmacists on this store’s team yet. Set a staff member’s designation to Pharmacist (Details → Partner portal accounts), then upload it here.' : 'No pharmacists on your team yet. In Staff, set a person’s designation to Pharmacist (or add their registration number), then upload it here.'}</p>
              )}
              <FieldError>{errors.staffId}</FieldError>
            </div>
          ) : null}
          <div className="sm:col-span-2">
            <Label htmlFor="doc-number">Number {needsNumber ? <span className="text-critical-600">*</span> : <span className="text-ink-400">(optional)</span>}</Label>
            <Input id="doc-number" value={number} onChange={(e) => setNumber(e.target.value.slice(0, 60))} placeholder={t ? NUMBER_HINT[t] : undefined} className="tnum" aria-invalid={Boolean(errors.number)} />
            <FieldError>{errors.number}</FieldError>
          </div>
          <div>
            <Label htmlFor="doc-from">Valid from</Label>
            <Input id="doc-from" type="date" value={validFrom} max={validUntil || undefined} onChange={(e) => setValidFrom(e.target.value)} className="tnum" aria-invalid={Boolean(errors.validFrom)} />
            <FieldError>{errors.validFrom}</FieldError>
          </div>
          <div>
            <Label htmlFor="doc-until">Valid until {needsUntil ? <span className="text-critical-600">*</span> : <span className="text-ink-400">(optional)</span>}</Label>
            <Input id="doc-until" type="date" value={validUntil} min={todayIso()} onChange={(e) => setValidUntil(e.target.value)} className="tnum" aria-invalid={Boolean(errors.validUntil)} />
            <FieldError>{errors.validUntil}</FieldError>
          </div>
        </div>
        <FilePicker id="doc-file" label="Document" required file={file} onChange={(f) => (setFile(f), setErrors((x) => ({ ...x, file: '' })))} error={errors.file} hint="A clear scan or photo of the whole document." />
        {submitter.canVerify ? (
          <label className="flex items-start gap-2 text-body-sm text-ink-700">
            <Checkbox checked={verify} onCheckedChange={(v) => setVerify(v === true)} className="mt-0.5" />
            <span>
              Verify now
              <span className="block text-caption text-ink-400">I’ve checked the original. Otherwise it waits in the verification queue.</span>
            </span>
          </label>
        ) : null}
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={() => void submit()} disabled={busy !== null || (isReg && !old && !pharmacists.length)}>
          <Upload />
          {busy === 'upload' ? 'Uploading file…' : busy === 'save' ? 'Saving…' : old ? 'Upload replacement' : verify ? 'Upload and verify' : kdc ? 'Upload' : 'Upload for review'}
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}
