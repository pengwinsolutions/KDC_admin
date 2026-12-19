'use client'
import { useCallback, useState } from 'react'
import { KeyRound, Laptop, LogOut, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { PasswordStrength } from '@/features/auth/PasswordStrength'
import { useResource } from '@/hooks/useResource'
import { api } from '@/lib/api/http'
import { ApiError, errorText } from '@/lib/api/errors'
import { dateTime } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { Logo } from './sidebar'

/** Change password (POST /auth/password/change). The server signs out every other session of the account. */
export function ChangePasswordDialog({ email, onDone }: { email?: string; onDone: () => void }) {
  return (
    <DialogContent title="Change password" description="Your other devices are signed out when you change it." className="max-w-md">
      <ChangePasswordForm email={email} onChanged={onDone} secondary={(busy) => <Button type="button" variant="secondary" onClick={onDone} disabled={busy}>Cancel</Button>} />
    </DialogContent>
  )
}

/**
 * The Partner portal's first step after signing in with a password KDC+ set (a login it created or
 * reset): the server allows nothing else until it is changed, so this replaces the whole portal.
 */
const JOURNEY = {
  pharmacy: [
    { t: 'Secure your account', d: 'Replace the temporary password from KDC+.' },
    { t: 'Set up your store', d: 'Licence, pharmacist, address and documents, about 10 minutes.' },
    { t: 'Go live on KDC+', d: 'KDC+ verifies your store, then orders start coming in.' },
  ],
  patient: [
    { t: 'Secure your account', d: 'Replace the temporary password you were given.' },
    { t: 'Your health, in one place', d: 'Consultations, prescriptions, lab reports and orders.' },
  ],
  admin: [
    { t: 'Secure your account', d: 'Replace the temporary password you were given.' },
    { t: 'Open your panel', d: 'Your menu shows what your access allows.' },
  ],
} as const

const PORTAL_NAME = { pharmacy: 'Partner portal', patient: 'Patient portal', admin: 'KDC+ panel' } as const

/**
 * First sign-in with a temporary password: a branded welcome on the left (what happens
 * next) and the change-password form on the right. Nothing else opens until it's done.
 */
export function ForcedPasswordChange({ email, name, audience = 'pharmacy', onChanged, onSignOut }: { email?: string; name?: string; audience?: keyof typeof JOURNEY; onChanged: () => void; onSignOut: () => void }) {
  const first = name?.trim().split(/\s+/)[0]
  const steps = JOURNEY[audience]
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section className="sidebar-dark relative hidden overflow-hidden px-12 py-10 text-white lg:flex lg:flex-col">
        <div aria-hidden className="pointer-events-none absolute -right-24 -bottom-24 size-[420px] rounded-full bg-[radial-gradient(circle,rgba(42,132,236,0.35),transparent_65%)]" />
        <div className="flex items-center gap-2.5">
          <span className="grid h-10 place-items-center rounded-[12px] bg-white px-3 shadow-[0_6px_16px_-6px_rgba(0,0,0,0.5)]"><Logo /></span>
          <span className="text-[13px] font-semibold text-white/80">{PORTAL_NAME[audience]}</span>
        </div>
        <div className="relative my-auto max-w-md py-10">
          <p className="text-caption font-semibold tracking-[0.14em] text-sky-300 uppercase">Welcome{first ? `, ${first}` : ''}</p>
          <h2 className="mt-2 font-display text-title-xl">{audience === 'pharmacy' ? 'Your pharmacy is joining KDC+' : 'Welcome to KDC+'}</h2>
          <p className="mt-3 text-body text-white/70">{audience === 'pharmacy' ? 'KDC+ has created your partner account. Three short steps and your store is ready for online orders.' : 'Your account is ready. One quick step to keep it secure.'}</p>
          <ol className="mt-8 space-y-0">
            {steps.map((s, i) => (
              <li key={s.t} className="relative flex gap-4 pb-6 last:pb-0">
                {i < steps.length - 1 ? <span aria-hidden className="absolute top-9 bottom-1 left-[17px] w-px bg-white/15" /> : null}
                <span className={cn('grid size-9 shrink-0 place-items-center rounded-full text-body-sm font-bold', i === 0 ? 'bg-white text-brand-700 shadow-[0_0_0_6px_rgba(255,255,255,0.12)]' : 'bg-white/10 text-white/70 ring-1 ring-white/20')}>{i + 1}</span>
                <div className="pt-1">
                  <p className={cn('text-body-sm font-semibold', i === 0 ? 'text-white' : 'text-white/80')}>{s.t}{i === 0 ? <span className="ml-2 rounded-full bg-sky-400/20 px-2 py-0.5 text-micro font-semibold text-sky-200">Now</span> : null}</p>
                  <p className="mt-0.5 text-caption text-white/55">{s.d}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <p className="flex items-center gap-2 text-caption text-white/50"><ShieldCheck className="size-4" />Your password is encrypted and never visible to KDC+ staff.</p>
      </section>

      <section className="flex flex-col items-center justify-center bg-ink-50/60 px-4 py-10 sm:px-8">
        <div className="mb-6 flex items-center gap-2.5 lg:hidden">
          <span className="grid h-10 place-items-center rounded-[12px] bg-white px-3 shadow-tile"><Logo /></span>
          <span className="text-[13px] font-semibold text-ink-500">{PORTAL_NAME[audience]}</span>
        </div>
        <div className="w-full max-w-[440px] overflow-hidden rounded-card bg-white shadow-lift ring-1 ring-ink-100/70" role="region" aria-labelledby="forced-password-title">
          <div className="h-1 bg-[linear-gradient(90deg,var(--color-brand-600),#7c3aed,#0891b2)]" />
          <div className="px-6 pt-6 pb-2">
            <span className="grid size-11 place-items-center rounded-[14px] bg-brand-50 text-brand-700 ring-1 ring-brand-100"><KeyRound className="size-5" /></span>
            <p className="mt-4 text-caption font-semibold text-brand-700">{audience === 'pharmacy' ? 'Step 1 of 3' : 'One last step'}</p>
            <h1 id="forced-password-title" className="mt-0.5 font-display text-title-md text-ink-900">Choose your own password</h1>
            <p className="mt-1 text-body-sm text-ink-500">You signed in with a temporary password from KDC+. Set a new one to continue.</p>
            {email ? (
              <p className="mt-3 inline-flex max-w-full items-center gap-2 rounded-full bg-ink-50 py-1 pr-3 pl-1 text-caption text-ink-600 ring-1 ring-ink-100">
                <span className="grid size-5 place-items-center rounded-full bg-brand-600 text-[10px] font-bold text-white uppercase">{(first ?? email)[0]}</span>
                <span className="truncate">{email}</span>
              </p>
            ) : null}
          </div>
          <ChangePasswordForm
            email={email}
            temporary
            onChanged={onChanged}
            secondary={(busy) => (
              <Button type="button" variant="ghost" onClick={onSignOut} disabled={busy}>
                <LogOut />
                Sign out
              </Button>
            )}
          />
        </div>
        <p className="mt-5 max-w-[440px] text-center text-caption text-ink-400">Didn’t get a temporary password, or it doesn’t work? Ask your KDC+ contact to reset it.</p>
      </section>
    </main>
  )
}

/** The current and new password (twice), as the dialog and the forced step share it. */
function ChangePasswordForm({ email, temporary, onChanged, secondary }: { email?: string; temporary?: boolean; onChanged: () => void; secondary: (busy: boolean) => React.ReactNode }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!current) return setError(temporary ? 'Enter the temporary password you were given.' : 'Enter your current password.')
    if (next.length < 8) return setError('Choose a new password of at least 8 characters.')
    if (next !== confirm) return setError('The new passwords don’t match.')
    setError(null)
    setBusy(true)
    try {
      await api.post('/auth/password/change', { currentPassword: current, newPassword: next })
      onChanged()
      const { toast } = await import('sonner')
      toast.success(temporary ? 'Password changed. Welcome to the Partner portal.' : 'Password changed. Your other devices were signed out.')
    } catch (err) {
      const field = err instanceof ApiError ? (err.fields.currentPassword?.[0] ?? err.fields.newPassword?.[0]) : undefined
      setError(field ?? errorText(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <DialogBody className="space-y-4">
        <input type="email" name="username" autoComplete="username" value={email ?? ''} readOnly hidden />
        <div>
          <Label htmlFor="cp-current">{temporary ? 'Temporary password' : 'Current password'}</Label>
          <Input id="cp-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} autoFocus />
        </div>
        <div>
          <Label htmlFor="cp-new">New password</Label>
          <Input id="cp-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          <PasswordStrength password={next} email={email} />
        </div>
        <div>
          <Label htmlFor="cp-confirm">Confirm new password</Label>
          <Input id="cp-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </div>
        {error ? <p role="alert" className="rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">{error}</p> : null}
      </DialogBody>
      <DialogFooter>
        {secondary(busy)}
        <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</Button>
      </DialogFooter>
    </form>
  )
}

interface ActiveSession {
  id: number
  platform: string | null
  ip: string | null
  userAgent: string | null
  createdAt: string
  lastUsedAt: string
  current: boolean
}

/** A readable name for a browser's user agent. */
function deviceName(ua: string | null): string {
  if (!ua) return 'Unknown device'
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser'
  const os = /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Linux/.test(ua) ? 'Linux' : ''
  return os ? `${browser} on ${os}` : browser
}

/** My sessions (GET /me/sessions): where this account is signed in, and signing out the others. */
export function SessionsDialog({ onDone }: { onDone: () => void }) {
  const fetchSessions = useCallback(() => api.get<ActiveSession[]>('/me/sessions'), [])
  const sessions = useResource(fetchSessions)
  const others = (sessions.data ?? []).filter((s) => !s.current)
  const [busy, setBusy] = useState(false)

  const signOut = async (ids: number[]) => {
    setBusy(true)
    try {
      await act(() => Promise.all(ids.map((id) => api.del(`/me/sessions/${id}`))), ids.length === 1 ? 'Signed out of that device' : 'Signed out of your other devices')
      sessions.reload()
    } catch {
      // toasted
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogContent title="My sessions" description="Where your account is signed in now." className="max-w-lg">
      <DialogBody>
        {sessions.loading && !sessions.data ? (
          <div className="space-y-2" aria-busy>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : sessions.error ? (
          <p role="alert" className="text-body-sm text-critical-700">{sessions.error}</p>
        ) : (
          <ul className="divide-y divide-ink-50">
            {(sessions.data ?? []).map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-2.5">
                <Laptop className="size-4 shrink-0 text-ink-400" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body-sm font-medium text-ink-800">
                    {deviceName(s.userAgent)} {s.current ? <span className="ml-1 rounded-chip bg-vital-50 px-1.5 py-0.5 text-micro font-semibold text-vital-700">This device</span> : null}
                  </p>
                  <p className="truncate text-caption text-ink-400">{s.ip ?? 'Unknown address'} · last active {dateTime(s.lastUsedAt)}</p>
                </div>
                {!s.current ? (
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => void signOut([s.id])} aria-label={`Sign out ${deviceName(s.userAgent)}`}>
                    Sign out
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onDone}>Close</Button>
        <Button type="button" variant="destructive-soft" disabled={busy || others.length === 0} onClick={() => void signOut(others.map((s) => s.id))}>
          <LogOut />
          Sign out other devices
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}
