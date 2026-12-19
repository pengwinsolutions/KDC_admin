'use client'
/** Settings: the guardian's ID check, who sees the family's records, the nominee and the consents on record (DPDP Act). */
import { useRef, useState } from 'react'
import { FileUp, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { date } from '@/lib/format'
import { phoneInput } from '@/lib/phone'
import { DEFAULT_UPLOADS, acceptFor, emailError, formatMobile, getIdentityCheck, getIdentityRules, getNominee, listConsents, listSharing, mobileError, nameError, removeNominee, revokeRecordAccess, saveNominee, submitIdentity, typesLabel, uploadError, type Nominee, type NomineeInput } from '@/services/portal/patient-account'
import { IDENTITY_DOCUMENTS, type IdentityDocument } from '@/types'
import { ChoiceChips, ConfirmDialog, Field, discardOk } from '../common'
import { Section } from '../ui/premium'
import { serverErrors } from './forms'

const LoadError = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <p className="text-body-sm text-critical-700" role="alert">{message} <button type="button" className="font-semibold underline" onClick={onRetry}>Try again</button></p>
)
const Loading = () => <div className="h-10 animate-pulse rounded bg-ink-50" />

const DOCUMENT_OPTIONS = Object.entries(IDENTITY_DOCUMENTS).map(([value, label]) => ({ value, label }))

/** The guardian's ID: shown once it is asked for (a child in the family, or children can't be added without it) or sent. */
export function IdentitySection() {
  const check = useResource(getIdentityCheck)
  const c = check.data
  if (!check.error && (!c || (c.status === 'none' && !c.needed && !c.required))) return null
  return (
    <Section title="Verify your ID" description="We check that the person consenting for a child is an adult. Send a photo or PDF of one ID. We delete it as soon as it is checked.">
      {check.error || !c ? (
        <LoadError message={check.error ?? ''} onRetry={check.reload} />
      ) : c.status === 'approved' ? (
        <p className="text-body-sm text-ink-700">Your ID is verified{c.reviewedAt ? ` (${date(c.reviewedAt)})` : ''}. We have deleted the copy you sent.</p>
      ) : c.status === 'pending' ? (
        <p className="text-body-sm text-ink-700">We are checking your {c.document ? IDENTITY_DOCUMENTS[c.document] : 'ID'}{c.submittedAt ? `, sent ${date(c.submittedAt)}` : ''}. We will let you know.</p>
      ) : (
        <>
          {c.status === 'rejected' ? <p className="mb-4 rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">We could not accept your ID{c.rejectReason ? `: ${c.rejectReason}` : '.'} Please send another.</p> : null}
          {c.required ? <p className="mb-4 text-body-sm text-ink-700">You can add a child once your ID is approved.</p> : null}
          <IdentityForm onSent={check.reload} />
        </>
      )}
    </Section>
  )
}

function IdentityForm({ onSent }: { onSent: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [document, setDocument] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const rules = useResource(getIdentityRules).data ?? { ...DEFAULT_UPLOADS, types: ['application/pdf', 'image/jpeg', 'image/png'] }
  const choose = (f: File | undefined) => {
    if (!f) return
    const wrong = uploadError(f, rules)
    setError(wrong)
    if (!wrong) setFile(f)
  }
  const send = async () => {
    if (!document) return setError('Choose which ID you are sending')
    if (!file) return setError('Choose a file')
    setBusy(true)
    setError(null)
    try {
      await submitIdentity(document as IdentityDocument, file)
      toast.success('We will check your ID and let you know')
      onSent()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-1.5 text-body-sm font-medium text-ink-700">Which ID?</p>
        <ChoiceChips label="Which ID?" options={DOCUMENT_OPTIONS} value={document} onChange={setDocument} />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button variant="secondary" onClick={() => input.current?.click()} disabled={busy}><FileUp />{file ? 'Choose another file' : 'Choose a file'}</Button>
        <span className="min-w-0 text-caption break-all text-ink-500">{file ? file.name : `${typesLabel(rules)}, up to ${rules.maxMb} MB`}</span>
        <input ref={input} type="file" accept={acceptFor(rules)} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => choose(e.target.files?.[0])} />
      </div>
      {error ? <p className="text-caption text-critical-700" role="alert">{error}</p> : null}
      <Button className="shadow-cta" onClick={() => void send()} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : null}Send for checking</Button>
    </div>
  )
}

export function SharingSection() {
  const sharing = useResource(listSharing)
  const [stopping, setStopping] = useState<Awaited<ReturnType<typeof listSharing>>[number] | null>(null)
  const whose = stopping?.member.isSelf ? 'your' : `${stopping?.member.name}’s`
  return (
    <Section title="Data sharing" description="Doctors who can see your family’s records now. Booking a doctor shares the records with them for a limited time.">
      {sharing.error ? (
        <LoadError message={sharing.error} onRetry={sharing.reload} />
      ) : !sharing.data ? (
        <Loading />
      ) : sharing.data.length ? (
        <ul className="divide-y divide-ink-50">
          {sharing.data.map((g) => (
            <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="text-body-sm font-semibold text-ink-800">{g.doctor.name}</p>
                <p className="tnum text-caption text-ink-500">{g.member.isSelf ? 'Your records' : `${g.member.name}’s records`} · until {date(g.expiresAt)}</p>
              </div>
              <Button variant="destructive-soft" size="sm" aria-label={`Stop ${g.doctor.name}’s access to ${g.member.isSelf ? 'your' : `${g.member.name}’s`} records`} onClick={() => setStopping(g)}>Stop access</Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body-sm text-ink-500">No doctor can see your family’s records right now.</p>
      )}
      <ConfirmDialog
        open={stopping !== null}
        onOpenChange={(o) => !o && setStopping(null)}
        title={`Stop ${stopping?.doctor.name ?? 'this doctor'}’s access?`}
        body={`They will no longer see ${whose} records. Booking them again shares the records again.`}
        confirmLabel="Stop access"
        onConfirm={async () => {
          if (!stopping) return
          try {
            await revokeRecordAccess(stopping.id)
            toast.success('Access stopped')
            setStopping(null)
            sharing.reload()
          } catch (e) {
            toast.error(errorText(e))
          }
        }}
      />
    </Section>
  )
}

export function NomineeSection() {
  const nominee = useResource(getNominee)
  const n = nominee.data
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  return (
    <Section title="Nominee" description="A nominee can exercise your data rights if you die or can’t act for yourself.">
      {nominee.error ? (
        <LoadError message={nominee.error} onRetry={nominee.reload} />
      ) : n ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-body-sm font-semibold text-ink-800">{n.name} · {n.relation}</p>
            <p className="tnum text-caption break-words text-ink-500">{formatMobile(n.mobile)}{n.email ? ` · ${n.email}` : ''}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setEditing(true)}><Pencil />Edit</Button>
            <Button variant="destructive-soft" onClick={() => setRemoving(true)}><Trash2 />Remove</Button>
          </div>
        </div>
      ) : nominee.loading ? (
        <Loading />
      ) : (
        <Button variant="secondary" onClick={() => setEditing(true)}><Plus />Add a nominee</Button>
      )}
      <Dialog open={editing} onOpenChange={setEditing}>
        {editing ? (
          <NomineeForm
            nominee={n}
            onClose={() => setEditing(false)}
            onSaved={() => {
              setEditing(false)
              nominee.reload()
            }}
          />
        ) : null}
      </Dialog>
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title="Remove your nominee?"
        body={n ? `${n.name} will no longer be able to exercise your data rights.` : null}
        confirmLabel="Remove nominee"
        cancelLabel="Keep"
        onConfirm={async () => {
          try {
            await removeNominee()
            toast.success('Nominee removed')
            setRemoving(false)
            nominee.reload()
          } catch (e) {
            toast.error(errorText(e))
          }
        }}
      />
    </Section>
  )
}

function NomineeForm({ nominee, onClose, onSaved }: { nominee: Nominee | null; onClose: () => void; onSaved: () => void }) {
  const [initial] = useState<NomineeInput>(() => ({ name: nominee?.name ?? '', relation: nominee?.relation ?? '', mobile: nominee?.mobile ?? '', email: nominee?.email ?? '' }))
  const [v, setV] = useState(initial)
  const [tried, setTried] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const dirty = JSON.stringify(v) !== JSON.stringify(initial)
  const local = { name: nameError(v.name), relation: v.relation.trim().length < 2 ? 'Enter how they are related to you' : null, mobile: mobileError(v.mobile, true), email: emailError(v.email) }
  const errors: Record<string, string | null> = { ...(tried ? local : {}), ...server }
  const set = (k: keyof NomineeInput, val: string) => {
    setV((x) => ({ ...x, [k]: val }))
    setServer({})
  }
  const save = async () => {
    setTried(true)
    if (Object.values(local).some(Boolean)) return
    setBusy(true)
    try {
      await saveNominee(v)
      toast.success('Nominee saved')
      onSaved()
    } catch (e) {
      setServer(serverErrors(e))
      toast.error(errorText(e))
      setBusy(false)
    }
  }
  return (
    <DialogContent
      title={nominee ? 'Edit nominee' : 'Add a nominee'}
      onEscapeKeyDown={(e) => !discardOk(dirty) && e.preventDefault()}
      onPointerDownOutside={(e) => !discardOk(dirty) && e.preventDefault()}
    >
      <form
        noValidate
        className="contents"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <DialogBody className="space-y-4 pb-3">
          <Field id="nm-name" label="Full name" required error={errors.name}>
            <Input id="nm-name" className="h-10" value={v.name} onChange={(e) => set('name', e.target.value)} aria-invalid={Boolean(errors.name)} maxLength={120} autoFocus />
          </Field>
          <Field id="nm-relation" label="Relationship" required error={errors.relation}>
            <Input id="nm-relation" className="h-10" value={v.relation} onChange={(e) => set('relation', e.target.value)} placeholder="Spouse, son, sister…" aria-invalid={Boolean(errors.relation)} maxLength={40} />
          </Field>
          <Field id="nm-mobile" label="Mobile number" required error={errors.mobile}>
            <Input id="nm-mobile" inputMode="numeric" className="h-10" value={v.mobile} onChange={(e) => set('mobile', phoneInput(e.target.value))} placeholder="98490 42187" aria-invalid={Boolean(errors.mobile)} />
          </Field>
          <Field id="nm-email" label="Email address" hint="Optional." error={errors.email}>
            <Input id="nm-email" type="email" className="h-10" value={v.email} onChange={(e) => set('email', e.target.value)} aria-invalid={Boolean(errors.email)} />
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => discardOk(dirty) && onClose()} disabled={busy}>Cancel</Button>
          <Button type="submit" className="shadow-cta" disabled={busy || !dirty}>{busy ? <Loader2 className="animate-spin" /> : null}Save nominee</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}

export function ConsentsSection() {
  const consents = useResource(listConsents)
  return (
    <Section title="Consents you’ve given" description="What you agreed to, and when.">
      {consents.error ? (
        <LoadError message={consents.error} onRetry={consents.reload} />
      ) : !consents.data ? (
        <Loading />
      ) : consents.data.length ? (
        <ul className="divide-y divide-ink-50">
          {consents.data.map((c, i) => (
            <li key={i} className="py-2.5">
              <p className="text-body-sm font-semibold text-ink-800">{c.kind === 'guardian' ? `Storing ${c.memberName ?? 'a child'}’s health information, as their parent or guardian` : 'Storing your health information'}</p>
              <p className="tnum text-caption text-ink-500">Given {date(c.givenAt)}{c.noticeVersion ? ` · notice version ${c.noticeVersion}` : ''}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body-sm text-ink-500">None recorded yet.</p>
      )}
    </Section>
  )
}
