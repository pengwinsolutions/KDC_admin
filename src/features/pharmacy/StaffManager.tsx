'use client'
import { useEffect, useRef, useState } from 'react'
import { Ban, CheckCircle2, Copy, IdCard, KeyRound, Link2, LockKeyhole, LogOut, MailPlus, MoreHorizontal, RotateCcwKey, Sparkles, UserPlus, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { ApiError, errorText } from '@/lib/api/errors'
import { dateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { act } from '@/lib/task'
import { confirmAction } from '@/store/overlay.store'
import type { InviteOutcome, IssuedCredentials, PharmacyStaff, PharmacyStaffAccessInput, PharmacyStaffInput, PharmacyStaffProfile } from '@/types'
import { DEFAULT_PRESET } from '../pharmacy-portal/permissions'
import { AccessChanges, StaffAccessEditor, StaffProfileFields, accessInput, draftOf, presetDraft, profileErrors, profileFieldLabel, profileOf, profilePatch, sameDraft, type AccessDraft, type ProfileDraft } from '../pharmacy-portal/StaffAccessEditor'
import { passwordProblems } from '../auth/PasswordStrength'
import { StaffList, accessOf, mobileDigits, staffFields } from './StaffList'

/** What a staff screen can do; the admin partner sheet and the owner's Staff page each bind their own routes. */
export interface StaffActions {
  /** `preset` / `permissions`: employees only (permissions left out: the preset's defaults). */
  invite: (input: PharmacyStaffInput) => Promise<InviteOutcome | null>
  resend: (id: string, shareLink: boolean) => Promise<InviteOutcome | null>
  revoke: (id: string) => Promise<void>
  setBlocked: (id: string, blocked: boolean, reason?: string) => Promise<void>
  /** KDC+ operations only. */
  signOut?: (id: string) => Promise<void>
  /** An employee's portal access (permissions null: the preset's defaults). Without it, access is shown but not chosen. */
  setAccess?: (id: string, input: PharmacyStaffAccessInput) => Promise<unknown>
  /** Designation and pharmacist registration. */
  updateProfile?: (id: string, profile: PharmacyStaffProfile) => Promise<unknown>
  /** A login with a user ID (email) and temporary password instead of an invitation link (password left out: generated). */
  createLogin?: (input: PharmacyStaffInput & { password?: string }) => Promise<IssuedCredentials>
  /** A new temporary password, sent to them; signed out everywhere. */
  resetPassword?: (id: string) => Promise<IssuedCredentials>
}

interface Props {
  pharmacyName: string
  rows: PharmacyStaff[] | null
  loading: boolean
  error: string | null
  reload: () => void
  actions: StaffActions
  /** Owner / staff choice in the invite form (KDC+ only; owners invite staff). */
  withRole: boolean
  /** Whether this row may be changed here (the owner: employees only, never themself). */
  manageable: (r: PharmacyStaff) => boolean
  canManage: boolean
  inviteLabel?: string
  /** Rows whose profile (only) may be edited although they can't be managed, e.g. the owner's own. */
  profileEditable?: (r: PharmacyStaff) => boolean
  /** A manager who isn't the owner: the access they hold, the most they can give or take away. */
  limitTo?: readonly string[] | null
}

/**
 * The people of a partner pharmacy, with their invitation state, and the actions
 * on them: invite, resend (a new link), copy the link (shown once), withdraw the
 * invite, disable / enable, and (KDC+) sign out of every device.
 */
export function StaffManager({ pharmacyName, rows, loading, error, reload, actions, withRole, manageable, canManage, inviteLabel = 'Invite', profileEditable, limitTo }: Props) {
  const [shown, setShown] = useState<{ name: string; email: string; outcome: InviteOutcome } | null>(null)
  const [inviting, setInviting] = useState<'invite' | 'login' | null>(null)
  const [editing, setEditing] = useState<PharmacyStaff | null>(null)
  const [issued, setIssued] = useState<IssuedCredentials | null>(null)
  // The button that opened the invite (or create-login) dialog: focus goes back to it when that flow ends,
  // since the dialog is unmounted rather than closed and would otherwise leave focus on <body>.
  const opener = useRef<HTMLElement | null>(null)
  const startInvite = (k: 'invite' | 'login') => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setInviting(k)
  }
  const refocus = () => requestAnimationFrame(() => (opener.current?.isConnected ? opener.current.focus() : undefined))
  // The link or sign-in details shown right after an invite: closing them goes back to the opener too.
  const afterInvite = useRef(false)
  const refocusAfterClose = (e: Event) => {
    if (!afterInvite.current) return
    afterInvite.current = false
    if (opener.current?.isConnected) {
      e.preventDefault()
      opener.current.focus()
    }
  }
  const endInvite = () => {
    setInviting(null)
    refocus()
  }

  /** The link came back: email can't go out, or it was asked for. Shown once. */
  const reveal = (name: string, email: string, outcome: InviteOutcome | null) => {
    if (outcome?.link) setShown({ name, email, outcome })
  }

  const invited = (name: string, email: string, outcome: InviteOutcome | null) => {
    setInviting(null)
    reload()
    afterInvite.current = Boolean(outcome?.link)
    if (outcome?.link) reveal(name, email, outcome)
    else refocus()
  }

  const loginCreated = (credentials: IssuedCredentials) => {
    setInviting(null)
    reload()
    afterInvite.current = true
    setIssued(credentials)
  }

  const resetPassword = (r: PharmacyStaff) =>
    confirmAction({
      title: `Reset ${r.name}’s password?`,
      description: `They are signed out everywhere and get a new temporary password${r.status === 'pending' ? ' (their invitation link stops working)' : ''}, sent to ${r.email} when email is set up. They choose their own password when they next sign in.`,
      confirmLabel: 'Reset & send',
      onConfirm: async () => {
        const credentials = await act(() => actions.resetPassword!(r.id), (c) => sentText(c))
        reload()
        setIssued(credentials)
      },
    })

  const resend = async (r: PharmacyStaff, shareLink: boolean) => {
    try {
      const outcome = await act(() => actions.resend(r.id, shareLink), (o) => (shareLink ? 'New invitation link ready' : o?.emailQueued ? `Invitation emailed again to ${r.email}` : 'New invitation link ready'))
      reload()
      reveal(r.name, r.email, outcome)
    } catch {
      // toasted
    }
  }

  const revoke = (r: PharmacyStaff) =>
    confirmAction({
      title: `Withdraw ${r.name}’s invitation?`,
      description: 'The link stops working. You can send a new invitation later.',
      confirmLabel: 'Withdraw invite',
      destructive: true,
      onConfirm: async () => {
        await act(() => actions.revoke(r.id), 'Invitation withdrawn')
        reload()
      },
    })

  const toggle = (r: PharmacyStaff) => {
    const disabling = r.status !== 'blocked'
    confirmAction({
      title: disabling ? `Disable ${r.name}?` : `Enable ${r.name}?`,
      description: disabling ? 'They are signed out everywhere and can’t sign in until the account is enabled again. An open invitation stops working.' : r.status === 'blocked' && !r.lastLoginAt ? 'They can be sent a new invitation.' : 'They can sign in again with their password.',
      confirmLabel: disabling ? 'Disable' : 'Enable',
      destructive: disabling,
      onConfirm: async () => {
        await act(() => actions.setBlocked(r.id, disabling), disabling ? `${r.name} is disabled and signed out` : `${r.name} is enabled`)
        reload()
      },
    })
  }

  const signOut = (r: PharmacyStaff) =>
    confirmAction({
      title: `Sign ${r.name} out everywhere?`,
      description: 'Every open session ends. They can sign in again with their password.',
      confirmLabel: 'Sign out',
      onConfirm: async () => {
        await act(() => actions.signOut!(r.id), `${r.name} is signed out of every device`)
        reload()
      },
    })

  const rowActions = (r: PharmacyStaff) => {
    const profileOnly = !(canManage && manageable(r)) && Boolean(actions.updateProfile && profileEditable?.(r))
    if (profileOnly) {
      return (
        <Button variant="ghost" size="icon" aria-label={`Edit ${r.name}’s profile`} title="Edit profile" onClick={() => setEditing(r)}>
          <IdCard />
        </Button>
      )
    }
    if (!canManage || !manageable(r)) return null
    const a = accessOf(r)
    const pending = a.key === 'invited' || a.key === 'expired' || a.key === 'revoked'
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Actions for ${r.name}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {pending && r.status !== 'blocked' ? (
            <>
              <DropdownMenuItem onSelect={() => void resend(r, false)}>
                <MailPlus />
                {a.key === 'invited' ? 'Resend invite' : 'Send a new invite'}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void resend(r, true)}>
                <Link2 />
                Copy invite link
              </DropdownMenuItem>
              {a.key === 'invited' ? (
                <DropdownMenuItem onSelect={() => revoke(r)}>
                  <XCircle />
                  Withdraw invite
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
            </>
          ) : null}
          {(actions.setAccess && r.role === 'employee') || actions.updateProfile ? (
            <DropdownMenuItem onSelect={() => setEditing(r)}>
              {r.role === 'employee' && actions.setAccess ? <KeyRound /> : <IdCard />}
              {r.role === 'employee' && actions.setAccess ? 'Access & profile' : 'Edit profile'}
            </DropdownMenuItem>
          ) : null}
          {actions.resetPassword && r.status !== 'blocked' && r.status !== 'deactivated' ? (
            <DropdownMenuItem onSelect={() => resetPassword(r)}>
              <RotateCcwKey />
              Reset password & send
            </DropdownMenuItem>
          ) : null}
          {actions.signOut && r.status === 'active' ? (
            <DropdownMenuItem onSelect={() => signOut(r)}>
              <LogOut />
              Sign out everywhere
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem destructive={r.status !== 'blocked'} onSelect={() => toggle(r)}>
            {r.status === 'blocked' ? <CheckCircle2 /> : <Ban />}
            {r.status === 'blocked' ? 'Enable account' : 'Disable account'}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  return (
    <>
      {canManage ? (
        <div className="mb-2 flex justify-end gap-2">
          {actions.createLogin ? (
            <Button size="sm" variant="secondary" onClick={() => startInvite('login')}>
              <LockKeyhole />
              Create login
            </Button>
          ) : null}
          <Button size="sm" onClick={() => startInvite('invite')}>
            <UserPlus />
            {inviteLabel}
          </Button>
        </div>
      ) : null}
      <StaffList rows={rows} loading={loading} error={error} onRetry={reload} actions={canManage || profileEditable ? rowActions : undefined} />
      {inviting ? (
        <InviteDialog
          pharmacyName={pharmacyName}
          withRole={withRole}
          withAccess={Boolean(actions.setAccess)}
          limitTo={limitTo}
          suggestOwner={withRole && !rows?.some((s) => s.role === 'owner' && s.status !== 'blocked')}
          invite={actions.invite}
          createLogin={inviting === 'login' ? actions.createLogin : undefined}
          onInvited={invited}
          onLoginCreated={loginCreated}
          onCancel={endInvite}
        />
      ) : null}
      {editing ? (
        <AccessDialog
          person={editing}
          setAccess={editing.role === 'employee' && canManage && manageable(editing) ? actions.setAccess : undefined}
          updateProfile={actions.updateProfile}
          limitTo={limitTo}
          onSaved={() => {
            setEditing(null)
            reload()
          }}
          onCancel={() => setEditing(null)}
        />
      ) : null}
      <Dialog open={shown !== null} onOpenChange={(o) => !o && setShown(null)}>
        {shown ? <InviteLinkDialog {...shown} onDone={() => setShown(null)} onCloseAutoFocus={refocusAfterClose} /> : null}
      </Dialog>
      <Dialog open={issued !== null} onOpenChange={(o) => !o && setIssued(null)}>
        {issued ? <CredentialsDialog credentials={issued} onDone={() => setIssued(null)} onCloseAutoFocus={refocusAfterClose} /> : null}
      </Dialog>
    </>
  )
}

/** The invitation link, shown once: it isn't stored anywhere it could be shown again. */
function InviteLinkDialog({ name, email, outcome, onDone, onCloseAutoFocus }: { name: string; email: string; outcome: InviteOutcome; onDone: () => void; onCloseAutoFocus?: (e: Event) => void }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(outcome.link ?? '')
      setCopied(true)
      toast.success('Invite link copied')
    } catch {
      toast.error('Couldn’t copy. Select the link and copy it.')
    }
  }
  return (
    <DialogContent title={`Invitation link for ${name}`} description={outcome.emailQueued ? `We also emailed it to ${email}.` : `${outcome.reason ?? 'Email can’t go out right now'}, so share this link with ${name} yourself.`} className="max-w-lg" onCloseAutoFocus={onCloseAutoFocus}>
      <DialogBody className="space-y-3">
        <div className="flex gap-2">
          <Input readOnly value={outcome.link ?? ''} aria-label="Invitation link" onFocus={(e) => e.currentTarget.select()} className="font-mono text-caption" />
          <Button type="button" onClick={() => void copy()}>
            <Copy />
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
        <p className="text-caption text-ink-500">
          Shown once. Anyone with this link can set the password for {email}, so send it only to them. It works once and expires {dateTime(outcome.expiresAt)}. A new invite replaces it.
        </p>
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onDone}>Done</Button>
      </DialogFooter>
    </DialogContent>
  )
}

const CHANNEL = { email: 'email', sms: 'SMS' } as const

/** The toast after a login is created or reset: where the details went. */
function sentText(c: IssuedCredentials | null) {
  if (!c) return 'Done'
  return c.sentVia.length ? `Sign-in details sent by ${c.sentVia.map((x) => CHANNEL[x]).join(' and ')}` : 'Login ready. Share the sign-in details yourself.'
}

/**
 * The user ID, temporary password and sign-in address, shown once (only a hash of the password is
 * kept), with copy buttons and which channels they were sent on.
 */
export function CredentialsDialog({ credentials: c, onDone, onCloseAutoFocus }: { credentials: IssuedCredentials; onDone: () => void; onCloseAutoFocus?: (e: Event) => void }) {
  const [copied, setCopied] = useState<string | null>(null)
  const copy = async (what: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
      toast.success(`${what} copied`)
    } catch {
      toast.error('Couldn’t copy. Select the text and copy it.')
    }
  }
  const all = `KDC+ Partner portal\nSign in at: ${c.loginUrl}\nUser ID: ${c.userId}\nTemporary password: ${c.password}\nYou will be asked to choose your own password when you sign in.`
  const field = (label: string, value: string, mono = false) => (
    <div>
      <Label htmlFor={`cred-${label}`}>{label}</Label>
      <div className="flex gap-2">
        <Input id={`cred-${label}`} readOnly value={value} onFocus={(e) => e.currentTarget.select()} className={cn(mono && 'font-mono')} />
        <Button type="button" variant="secondary" onClick={() => void copy(label, value)} aria-label={`Copy ${label.toLowerCase()}`}>
          <Copy />
          {copied === label ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  )
  const skipped = (['email', 'sms'] as const).filter((x) => c.delivery[x].status !== 'sent')
  return (
    <DialogContent title={`Sign-in details for ${c.name}`} description="Shown once: the password isn’t stored anywhere it could be shown again." className="max-w-lg" onCloseAutoFocus={onCloseAutoFocus}>
      <DialogBody className="space-y-3">
        {field('User ID', c.userId)}
        {field('Password', c.password, true)}
        {field('Sign-in page', c.loginUrl)}
        <div role="status" className={cn('rounded-chip px-3 py-2 text-caption', c.sentVia.length ? 'bg-vital-50 text-vital-700' : 'bg-caution-50 text-caution-700')}>
          {c.sentVia.length ? (
            <p>Sent by {c.sentVia.map((x) => `${CHANNEL[x]}${c.delivery[x].to ? ` to ${c.delivery[x].to}` : ''}`).join(' and ')}.</p>
          ) : (
            <p className="font-medium">Not sent: share these details with {c.name} yourself.</p>
          )}
          {skipped.map((x) => (
            <p key={x}>
              {c.delivery[x].status === 'failed' ? `${CHANNEL[x][0].toUpperCase()}${CHANNEL[x].slice(1)} failed` : `No ${CHANNEL[x]}`}: {c.delivery[x].reason}
            </p>
          ))}
        </div>
        <p className="text-caption text-ink-500">They must choose their own password when they first sign in. Send these only to {c.name}; anyone with them can sign in until then. Reset the password again if they’re lost.</p>
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={() => void copy('Sign-in details', all)}>
          <Copy />
          Copy all
        </Button>
        <Button type="button" onClick={onDone}>Done</Button>
      </DialogFooter>
    </DialogContent>
  )
}

/** A strong, readable temporary password (no 0/O, 1/l/I), e.g. "Kq7m-Xa3P-wz9R"; the server checks it like any other. */
export function generatePassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint32Array(12))
    const s = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
    if (/[A-Z]/.test(s) && /[a-z]/.test(s) && /\d/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
/** The server's limits (name 2–120, email 254, a 10-digit mobile with room for +91 and spaces). */
const MAX_LEN = { name: 120, email: 254, mobile: 16 } as const

/** Warns before the tab closes or reloads while `dirty`. */
function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
}

/** The footer line that asks before unsaved changes are thrown away. */
function DiscardPrompt({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  return (
    <div role="alertdialog" aria-label="Discard unsaved changes?" className="flex w-full flex-wrap items-center justify-between gap-2 rounded-chip bg-caution-50 px-3 py-2">
      <span className="text-body-sm text-caution-700">You have unsaved changes. Discard them?</span>
      <span className="flex gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onKeep}>Keep editing</Button>
        <Button type="button" variant="destructive-soft" size="sm" onClick={onDiscard}>Discard</Button>
      </span>
    </div>
  )
}

/**
 * The invite form: name, email, mobile, the role (KDC+ only), designation and
 * pharmacist registration and, for staff, their access (a role preset, or
 * custom ticks in the matrix; the standard staff preset to start). With
 * `createLogin` it creates a login instead: the email is the user
 * ID, with a temporary password typed or generated (blank: the server makes one).
 */
function InviteDialog({ pharmacyName, withRole, withAccess, limitTo, suggestOwner, invite, createLogin, onInvited, onLoginCreated, onCancel }: { pharmacyName: string; withRole: boolean; withAccess: boolean; limitTo?: readonly string[] | null; suggestOwner: boolean; invite: StaffActions['invite']; createLogin?: StaffActions['createLogin']; onInvited: (name: string, email: string, outcome: InviteOutcome | null) => void; onLoginCreated: (credentials: IssuedCredentials) => void; onCancel: () => void }) {
  const fields = staffFields(withRole)
  const [v, setV] = useState({ name: '', email: '', mobile: '', role: withRole ? (suggestOwner ? 'owner' : 'employee') : 'employee', password: '' })
  // A manager who isn't the owner may not hold the standard set: they start from nothing.
  const [start] = useState<AccessDraft>(() => (limitTo && !presetDraft(DEFAULT_PRESET).permissions.every((p) => limitTo.includes(p)) ? { preset: DEFAULT_PRESET, custom: true, permissions: [] } : presetDraft(DEFAULT_PRESET)))
  const [access, setAccess] = useState<AccessDraft>(start)
  const [profile, setProfile] = useState<ProfileDraft>(() => profileOf(null))
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const employee = v.role === 'employee'
  const dirty = Boolean(v.name || v.email || v.mobile || v.password) || !sameDraft(access, start) || Object.keys(profilePatch(profileOf(null), profile)).length > 0
  useUnsavedGuard(dirty && !busy)
  const set = (k: keyof typeof v, value: string) => {
    setV((s) => ({ ...s, [k]: value }))
    setErrors((e) => ({ ...e, [k]: undefined }))
  }
  const close = () => (dirty && !busy ? setLeaving(true) : onCancel())
  const pErrors = profileErrors(profile)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const next: Record<string, string | undefined> = {
      name: v.name.trim().length < 2 ? 'Full name is required.' : v.name.trim().length > MAX_LEN.name ? `Keep the name to ${MAX_LEN.name} characters.` : undefined,
      email: !EMAIL.test(v.email.trim()) ? (v.email.trim() ? 'Enter a valid email address.' : 'Email is required.') : undefined,
      mobile: fields.find((f) => f.name === 'mobile')?.validate?.(v.mobile, v),
      password: createLogin && v.password ? passwordProblems(v.password, { email: v.email.trim(), mobile: mobileDigits(v.mobile) })[0] : undefined,
    }
    setErrors(next)
    if (Object.values(next).some(Boolean) || Object.keys(pErrors).length) return
    setBusy(true)
    setServerError(null)
    const name = v.name.trim()
    const email = v.email.trim().toLowerCase()
    const role = withRole ? (v.role as 'owner' | 'employee') : 'employee'
    const p = profilePatch(profileOf(null), profile)
    const staffAccess = withAccess && role === 'employee' ? { preset: access.preset, ...(access.custom ? { permissions: access.permissions } : {}) } : {}
    const input: PharmacyStaffInput = { name, email, role, mobile: mobileDigits(v.mobile) || undefined, ...staffAccess, ...(Object.fromEntries(Object.entries(p).filter(([, x]) => x !== null)) as Partial<PharmacyStaffInput>), ...(role === 'owner' ? { designation: undefined } : {}) }
    try {
      if (createLogin) {
        onLoginCreated(await act(() => createLogin({ ...input, ...(v.password ? { password: v.password } : {}) }), (c) => sentText(c)))
        return
      }
      const outcome = await act(() => invite(input), (o) => (o?.emailQueued ? `Invitation emailed to ${email}` : `${name} is invited. Share the link with them.`))
      onInvited(name, email, outcome)
    } catch (err) {
      if (err instanceof ApiError) {
        const inline = Object.fromEntries(Object.entries(err.fields).filter(([k, m]) => ['name', 'email', 'mobile', 'password'].includes(k) && m[0]).map(([k, m]) => [k, m[0]]))
        setErrors((x) => ({ ...x, ...inline }))
        setServerError(Object.keys(inline).length ? null : errorText(err))
      }
      setBusy(false)
    }
  }

  const input = (k: 'name' | 'email' | 'mobile') => {
    const f = fields.find((x) => x.name === k)!
    return (
      <div className={cn(f.full && 'sm:col-span-2')}>
        <Label htmlFor={`invite-${k}`}>
          {f.label}
          {f.required ? <span className="text-critical-600"> *</span> : null}
        </Label>
        <Input id={`invite-${k}`} type={k === 'email' ? 'email' : 'text'} value={v[k]} onChange={(e) => set(k, e.target.value)} placeholder={f.placeholder} aria-invalid={Boolean(errors[k])} autoComplete="off" maxLength={MAX_LEN[k]} />
        {errors[k] ? <p className="mt-1 text-caption text-critical-700">{errors[k]}</p> : f.hint ? <p className="mt-1 text-caption text-ink-400">{f.hint}</p> : null}
      </div>
    )
  }

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent
        title={createLogin ? `Create a login for ${pharmacyName}` : `Invite to ${pharmacyName}`}
        description={createLogin ? 'Set up their user ID and a temporary password; we send them by email (and SMS when set up) and show them to you once.' : withRole ? 'Owners have everything; staff get the access you choose below.' : 'Choose their role preset, or tick exactly what they can do.'}
        className="max-w-4xl"
      >
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogBody className="space-y-5">
            <section className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
              {input('name')}
              {input('email')}
              {input('mobile')}
              {createLogin ? (
                <div className="sm:col-span-2">
                  <Label htmlFor="invite-password">Temporary password</Label>
                  <div className="flex gap-2">
                    <Input id="invite-password" type="text" value={v.password} onChange={(e) => set('password', e.target.value)} placeholder="Leave blank to generate one" aria-invalid={Boolean(errors.password)} autoComplete="new-password" spellCheck={false} className="font-mono" />
                    <Button type="button" variant="secondary" onClick={() => set('password', generatePassword())} disabled={busy}>
                      <Sparkles />
                      Generate
                    </Button>
                  </div>
                  {errors.password ? <p className="mt-1 text-caption text-critical-700">{errors.password}</p> : <p className="mt-1 text-caption text-ink-400">The email is their user ID. They must choose their own password when they first sign in.</p>}
                </div>
              ) : null}
              {withRole ? (
                <div>
                  <Label htmlFor="invite-role">
                    Role<span className="text-critical-600"> *</span>
                  </Label>
                  <Select id="invite-role" value={v.role} onValueChange={(x) => set('role', x)} options={fields.find((f) => f.name === 'role')?.options ?? []} ariaLabel="Role" />
                </div>
              ) : null}
            </section>
            <section>
              <h3 className="mb-2 text-body-sm font-semibold text-ink-800">Profile</h3>
              <StaffProfileFields value={profile} onChange={setProfile} owner={!employee} errors={pErrors} disabled={busy} />
            </section>
            {withAccess && employee ? <StaffAccessEditor value={access} onChange={setAccess} limitTo={limitTo} disabled={busy} /> : null}
            {serverError ? <p role="alert" className="rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">{serverError}</p> : null}
          </DialogBody>
          <DialogFooter>
            {leaving ? (
              <DiscardPrompt onKeep={() => setLeaving(false)} onDiscard={onCancel} />
            ) : (
              <>
                <Button type="button" variant="secondary" onClick={close} disabled={busy}>Cancel</Button>
                <Button type="submit" disabled={busy}>{busy ? (createLogin ? 'Creating…' : 'Sending…') : createLogin ? 'Create & send' : 'Send invite'}</Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * One person's access and profile: choose a preset or tick the matrix, edit the
 * designation and registration, review what changes (+n / −n), then save. Access
 * applies at once, on every device they're signed in on. Without `setAccess`
 * (owners, or people this manager can't change) only the profile is editable.
 */
function AccessDialog({ person, setAccess, updateProfile, limitTo, onSaved, onCancel }: { person: PharmacyStaff; setAccess?: StaffActions['setAccess']; updateProfile?: StaffActions['updateProfile']; limitTo?: readonly string[] | null; onSaved: () => void; onCancel: () => void }) {
  const savedAccess = draftOf(person)
  const savedProfile = profileOf(person)
  const [access, setDraft] = useState<AccessDraft>(savedAccess)
  const [profile, setProfile] = useState<ProfileDraft>(savedProfile)
  const [reviewing, setReviewing] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [busy, setBusy] = useState(false)
  const accessChanged = Boolean(setAccess) && !sameDraft(access, savedAccess)
  const patch = updateProfile ? profilePatch(savedProfile, profile) : {}
  const profileChanged = Object.keys(patch).length > 0
  const dirty = accessChanged || profileChanged
  const pErrors = profileErrors(profile)
  useUnsavedGuard(dirty && !busy)
  const close = () => (dirty && !busy ? setLeaving(true) : onCancel())

  async function confirm() {
    setBusy(true)
    try {
      await act(async () => {
        if (accessChanged) await setAccess!(person.id, accessInput(access))
        if (profileChanged) await updateProfile!(person.id, patch)
      }, `${person.name}’s ${accessChanged && profileChanged ? 'access and profile' : accessChanged ? 'access' : 'profile'} saved`)
      onSaved()
    } catch {
      setBusy(false)
      setReviewing(false)
    }
  }

  const title = setAccess ? `${person.name}: access & profile` : `${person.name}: profile`
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent
        title={title}
        description={reviewing ? 'Check the changes. Access applies straight away, on every device they’re signed in on.' : setAccess ? 'What they can do in the store’s Partner portal, and who they are at the store.' : person.role === 'owner' ? 'The owner always has every permission.' : 'Their designation and pharmacist registration.'}
        className={setAccess ? 'max-w-4xl' : 'max-w-2xl'}
      >
        <DialogBody className="space-y-5">
          {reviewing ? (
            <div className="space-y-3 pt-1 pb-3">
              {accessChanged ? <AccessChanges from={savedAccess} to={access} /> : null}
              {profileChanged ? (
                <div className="space-y-1 text-body-sm">
                  {Object.entries(patch).map(([k, val]) => (
                    <p key={k}>
                      <span className="font-medium text-ink-800">{profileFieldLabel(k)}:</span> {savedProfile[k as keyof ProfileDraft] || '—'} → {val ?? '—'}
                    </p>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <>
              {updateProfile ? (
                <section>
                  <h3 className="mb-2 text-body-sm font-semibold text-ink-800">Profile</h3>
                  <StaffProfileFields value={profile} onChange={setProfile} owner={person.role === 'owner'} errors={pErrors} disabled={busy} />
                </section>
              ) : null}
              {setAccess ? <StaffAccessEditor value={access} onChange={setDraft} baseline={savedAccess} limitTo={limitTo} disabled={busy} /> : null}
            </>
          )}
        </DialogBody>
        <DialogFooter className="sm:justify-between">
          {leaving ? (
            <DiscardPrompt onKeep={() => setLeaving(false)} onDiscard={onCancel} />
          ) : reviewing ? (
            <>
              <Button variant="secondary" onClick={() => setReviewing(false)} disabled={busy}>Back</Button>
              <Button onClick={() => void confirm()} disabled={busy} variant={accessChanged && !access.permissions.length ? 'destructive' : undefined}>{busy ? 'Saving…' : 'Confirm and save'}</Button>
            </>
          ) : (
            <>
              <span className="text-caption text-ink-400">
                {dirty ? (
                  <>
                    Unsaved changes
                    {accessChanged ? <span> · access <span className="font-medium text-vital-700">+{access.permissions.filter((p) => !savedAccess.permissions.includes(p)).length}</span> / <span className="font-medium text-critical-700">−{savedAccess.permissions.filter((p) => !access.permissions.includes(p)).length}</span></span> : null}
                    {profileChanged ? ' · profile' : null}
                  </>
                ) : (
                  'No changes yet'
                )}
              </span>
              <span className="flex gap-2">
                <Button variant="secondary" onClick={close}>Cancel</Button>
                <Button onClick={() => setReviewing(true)} disabled={!dirty || Object.keys(pErrors).length > 0}>Review changes…</Button>
              </span>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
