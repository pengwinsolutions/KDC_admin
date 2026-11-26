'use client'
import { useCallback, useState } from 'react'
import { Laptop, LogOut } from 'lucide-react'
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

/** Change password (POST /auth/password/change). The server signs out every other session of the account. */
export function ChangePasswordDialog({ email, onDone }: { email?: string; onDone: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!current) return setError('Enter your current password.')
    if (next.length < 8) return setError('Choose a new password of at least 8 characters.')
    if (next !== confirm) return setError('The new passwords don’t match.')
    setError(null)
    setBusy(true)
    try {
      await api.post('/auth/password/change', { currentPassword: current, newPassword: next })
      onDone()
      const { toast } = await import('sonner')
      toast.success('Password changed. Your other devices were signed out.')
    } catch (err) {
      const field = err instanceof ApiError ? (err.fields.currentPassword?.[0] ?? err.fields.newPassword?.[0]) : undefined
      setError(field ?? errorText(err))
      setBusy(false)
    }
  }

  return (
    <DialogContent title="Change password" description="Your other devices are signed out when you change it." className="max-w-md">
      <form onSubmit={submit} noValidate>
        <DialogBody className="space-y-4">
          <input type="email" name="username" autoComplete="username" value={email ?? ''} readOnly hidden />
          <div>
            <Label htmlFor="cp-current">Current password</Label>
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
          <Button type="button" variant="secondary" onClick={onDone} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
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
