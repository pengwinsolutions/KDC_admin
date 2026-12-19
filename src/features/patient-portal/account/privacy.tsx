'use client'
/** Settings: the patient's nominee and the consents on record (DPDP Act). */
import { useState } from 'react'
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { date } from '@/lib/format'
import { phoneInput } from '@/lib/phone'
import { emailError, formatMobile, getNominee, listConsents, mobileError, nameError, removeNominee, saveNominee, type Nominee, type NomineeInput } from '@/services/portal/patient-account'
import { ConfirmDialog, Field, discardOk } from '../common'
import { Section } from '../ui/premium'
import { serverErrors } from './forms'

const LoadError = ({ message, onRetry }: { message: string; onRetry: () => void }) => (
  <p className="text-body-sm text-critical-700" role="alert">{message} <button type="button" className="font-semibold underline" onClick={onRetry}>Try again</button></p>
)
const Loading = () => <div className="h-10 animate-pulse rounded bg-ink-50" />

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
