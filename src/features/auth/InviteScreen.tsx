'use client'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Building2, Clock, Eye, EyeOff, Link2Off, ShieldCheck, UserCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input, Label } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { LIVE } from '@/lib/api/config'
import { ApiError, errorText } from '@/lib/api/errors'
import { acceptInvitation, lookupInvitation, type InvitationInfo } from '@/lib/api/session'
import { FORGOT, LOGIN, PORTAL_HOME } from '@/lib/portal'
import { AuthFrame, DemoOnlyNotice, FormError } from './AuthFrame'
import { PasswordStrength, passwordProblems } from './PasswordStrength'

const KEY = 'kdc-invite-token'
const SHAPE = /^kdc_inv_[A-Za-z0-9_-]{43}$/

/**
 * The invitation link's token: taken from ?token= once, then kept in this tab
 * only (sessionStorage) and removed from the address bar, so it doesn't linger
 * in history, screenshots or a Referer.
 */
function useInviteToken(): string | null | undefined {
  const params = useSearchParams()
  const fromUrl = params.get('token')
  const [token, setToken] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    let t = fromUrl
    try {
      if (t) sessionStorage.setItem(KEY, t)
      else t = sessionStorage.getItem(KEY)
    } catch {
      // Storage blocked: the token from the address still works for this page view.
    }
    if (fromUrl) window.history.replaceState(null, '', window.location.pathname)
    // Reading the address and storage once, after mount (they don't exist during server rendering).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToken(t && SHAPE.test(t) ? t : null)
  }, [fromUrl])
  return token
}

const forget = () => {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // nothing stored
  }
}

type View = { kind: 'loading' } | { kind: 'invalid' } | { kind: 'error'; message: string } | { kind: 'info'; info: InvitationInfo }

/** /partner/invite?token=…: accept an invitation to the Partner portal. */
export function InviteScreen() {
  const token = useInviteToken()
  const [view, setView] = useState<View>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (token === undefined || !LIVE) return
    if (token === null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setView({ kind: 'invalid' })
      return
    }
    let alive = true
    lookupInvitation(token).then(
      (info) => alive && setView({ kind: 'info', info }),
      (e) => alive && setView(e instanceof ApiError && (e.status === 404 || e.status === 422) ? { kind: 'invalid' } : { kind: 'error', message: errorText(e) }),
    )
    return () => {
      alive = false
    }
  }, [token, attempt])

  return (
    <AuthFrame portal="pharmacy">
      {!LIVE ? (
        <DemoOnlyNotice what="Partner portal" />
      ) : view.kind === 'loading' ? (
        <div className="mt-4 space-y-3" aria-busy>
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-4 w-72" />
          <Skeleton className="h-11 w-full" />
        </div>
      ) : view.kind === 'error' ? (
        <div className="mt-2" role="alert">
          <h1 className="font-display text-title-lg text-ink-900">Can’t open the invitation</h1>
          <p className="mt-1 text-body-sm text-ink-500">{view.message}</p>
          <Button className="mt-6" onClick={() => setAttempt((a) => a + 1)}>Try again</Button>
        </div>
      ) : view.kind === 'invalid' ? (
        <Closed icon={Link2Off} title="This invitation link isn’t valid" body="The link may be incomplete or mistyped. Open it again from the invitation email, or ask your pharmacy owner or KDC+ to send a new one." />
      ) : view.info.state === 'valid' ? (
        <AcceptForm token={token!} info={view.info} onGone={() => setAttempt((a) => a + 1)} />
      ) : (
        <ClosedFor info={view.info} />
      )}
    </AuthFrame>
  )
}

function Closed({ icon: Icon, title, body, children }: { icon: typeof Clock; title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className="mt-2" role="alert">
      <span className="grid size-10 place-items-center rounded-tile bg-ink-50 text-ink-500" aria-hidden>
        <Icon className="size-5" />
      </span>
      <h1 className="mt-4 font-display text-title-lg text-ink-900">{title}</h1>
      <p className="mt-1 text-body-sm text-ink-500">{body}</p>
      {children}
    </div>
  )
}

function ClosedFor({ info }: { info: InvitationInfo }) {
  const who = info.role === 'owner' ? 'KDC+' : `your pharmacy owner (${info.pharmacy.name}) or KDC+`
  if (info.state === 'used') {
    return (
      <Closed icon={UserCheck} title="This invitation has already been used" body={`The account for ${info.email ?? 'this invitation'} is set up. Sign in to the Partner portal with your password.`}>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button asChild>
            <a href={LOGIN.pharmacy}>Sign in</a>
          </Button>
          <Button asChild variant="secondary">
            <a href={FORGOT.pharmacy}>Forgot password</a>
          </Button>
        </div>
      </Closed>
    )
  }
  if (info.state === 'expired') return <Closed icon={Clock} title="This invitation has expired" body={`Invitation links work for 72 hours. Ask ${who} to resend your invitation.`} />
  if (info.state === 'unavailable') return <Closed icon={Building2} title={`${info.pharmacy.name} isn’t active on KDC+`} body="Please contact KDC+ support." />
  return <Closed icon={Link2Off} title="This invitation is no longer valid" body={`A newer invitation may have replaced it, or it was withdrawn. Ask ${who} to send a new one.`} />
}

function AcceptForm({ token, info, onGone }: { token: string; info: InvitationInfo; onGone: () => void }) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [terms, setTerms] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { minLength, maxLength } = info.passwordPolicy
  const role = info.role === 'owner' ? 'Owner' : 'Staff'
  const place = [info.pharmacy.locality, info.pharmacy.city].filter(Boolean).join(', ')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const problems = passwordProblems(password, { email: info.email, minLength, maxLength })
    if (problems.length) return setError(`Choose another password: ${problems.join(', ').toLowerCase()}.`)
    if (password !== confirm) return setError('The two passwords don’t match.')
    if (!terms) return setError('Accept the KDC+ partner terms to continue.')
    setError(null)
    setBusy(true)
    try {
      await acceptInvitation(token, password)
      forget()
      // A full load: the Partner portal starts with its own session.
      window.location.replace(PORTAL_HOME.pharmacy)
    } catch (err) {
      setBusy(false)
      if (err instanceof ApiError && err.status === 410) {
        forget()
        onGone()
        return
      }
      setError(errorText(err))
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <h1 className="mt-2 font-display text-title-lg text-ink-900">Join {info.pharmacy.name}</h1>
      <p className="mt-1 text-body-sm text-ink-500">You’ve been invited to the KDC+ Partner portal. Choose a password to finish setting up your account.</p>
      <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-tile bg-ink-50 px-4 py-3 text-body-sm">
        <dt className="text-ink-400">Pharmacy</dt>
        <dd className="min-w-0 truncate font-medium text-ink-800">{info.pharmacy.name}{place ? <span className="font-normal text-ink-500"> · {place}</span> : null}</dd>
        <dt className="text-ink-400">Name</dt>
        <dd className="min-w-0 truncate text-ink-800">{info.name ?? '—'}</dd>
        <dt className="text-ink-400">Email</dt>
        <dd className="min-w-0 truncate text-ink-800">{info.email}</dd>
        <dt className="text-ink-400">Role</dt>
        <dd className="text-ink-800">{role}{info.role === 'owner' ? <span className="text-ink-500"> · orders, stock, staff and earnings</span> : <span className="text-ink-500"> · orders and stock</span>}</dd>
      </dl>
      {/* Lets password managers file the new password under this email. */}
      <input type="email" name="username" autoComplete="username" value={info.email ?? ''} readOnly hidden />
      <div className="mt-6 space-y-4">
        <div>
          <Label htmlFor="new-password">Password</Label>
          <div className="relative">
            <Input id="new-password" type={show ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={`At least ${minLength} characters`} className="h-11 pr-10" autoFocus />
            <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute top-1/2 right-3 -translate-y-1/2 text-ink-300 hover:text-ink-600">
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          <PasswordStrength password={password} email={info.email} minLength={minLength} maxLength={maxLength} />
        </div>
        <div>
          <Label htmlFor="confirm-password">Confirm password</Label>
          <Input id="confirm-password" type={show ? 'text' : 'password'} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="h-11" />
        </div>
        <label className="flex items-start gap-2.5 text-body-sm text-ink-600">
          <Checkbox checked={terms} onCheckedChange={(v) => setTerms(v === true)} className="mt-0.5" aria-label="I accept the KDC+ partner terms" />
          <span>I accept the KDC+ partner terms and privacy policy, and I’ll keep my password to myself.</span>
        </label>
      </div>
      <FormError text={error} />
      <Button type="submit" size="lg" className="mt-6 w-full shadow-cta" disabled={busy}>
        {busy ? 'Setting up…' : 'Set password and continue'}
      </Button>
      <p className="mt-4 flex items-start gap-2 text-caption text-ink-400">
        <ShieldCheck className="mt-px size-3.5 shrink-0" aria-hidden />
        This link works once and expires {new Date(info.expiresAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.
      </p>
    </form>
  )
}
