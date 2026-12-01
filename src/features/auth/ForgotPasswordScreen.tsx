'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { LIVE } from '@/lib/api/config'
import { errorText } from '@/lib/api/errors'
import { requestPasswordCode, resetPassword } from '@/lib/api/session'
import { LOGIN } from '@/lib/portal'
import { AuthFrame, DemoOnlyNotice, FormError, Notice } from './AuthFrame'
import { PasswordStrength } from './PasswordStrength'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/**
 * /forgot-password (opens on KDC+ team) and /partner/forgot-password (opens on
 * pharmacy partner): a code by email, then a new password. The person says which
 * kind of account it is; each reset asks the backend for that account type only,
 * so a partner can never reset a team account and vice versa.
 */
export function ForgotPasswordScreen({ portal: initial }: { portal: 'admin' | 'pharmacy' }) {
  const router = useRouter()
  const [portal, setPortal] = useState<'admin' | 'pharmacy'>(initial)
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const label = portal === 'admin' ? 'Work email' : 'Email'

  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (!EMAIL.test(email.trim())) return setError('Enter your email.')
    setError(null)
    setBusy(true)
    try {
      await requestPasswordCode(email.trim(), portal)
      setStep('code')
      setNotice(`If ${email.trim()} has ${portal === 'admin' ? 'a KDC+ team' : 'a Partner portal'} account, a code is on its way.`)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!/^\d{4,8}$/.test(code.trim())) return setError('Enter the code from the email.')
    if (password.length < 8) return setError('Choose a password of at least 8 characters.')
    setError(null)
    setBusy(true)
    try {
      await resetPassword(email.trim(), code.trim(), password, portal)
      router.replace(`${LOGIN[portal]}?reset=1`)
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <AuthFrame portal={portal}>
      <h1 className="mt-2 font-display text-title-lg text-ink-900">Set or reset your password</h1>
      {!LIVE ? (
        <DemoOnlyNotice what="password reset" />
      ) : step === 'email' ? (
        <form onSubmit={send} noValidate>
          <p className="mt-1 text-body-sm text-ink-500">We’ll email you a code to choose a new password. Invited to KDC+? Use the email you were invited with to set your first password and activate your account.</p>
          <fieldset className="mt-6">
            <legend className="text-body-sm font-medium text-ink-700">Your account</legend>
            <div role="radiogroup" className="mt-2 grid grid-cols-2 gap-1 rounded-ctl bg-ink-50 p-1">
              {(
                [
                  ['admin', 'KDC+ team'],
                  ['pharmacy', 'Pharmacy partner'],
                ] as const
              ).map(([value, text]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={portal === value}
                  onClick={() => { setPortal(value); setError(null) }}
                  className={portal === value ? 'rounded-chip bg-white px-3 py-2 text-body-sm font-semibold text-ink-900 shadow-sm' : 'rounded-chip px-3 py-2 text-body-sm font-medium text-ink-500 hover:text-ink-800'}
                >
                  {text}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="mt-4">
            <Label htmlFor="email">{label}</Label>
            <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" autoFocus />
          </div>
          <FormError text={error} />
          <Button type="submit" size="lg" className="mt-6 w-full shadow-cta" disabled={busy}>
            {busy ? 'Please wait…' : 'Email me a code'}
          </Button>
        </form>
      ) : (
        <form onSubmit={save} noValidate>
          <p className="mt-1 text-body-sm text-ink-500">Enter the code from the email and choose a new password.</p>
          {notice ? <Notice>{notice}</Notice> : null}
          <div className="mt-6 space-y-4">
            <div>
              <Label htmlFor="code">Code</Label>
              <Input id="code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="6-digit code" className="h-11 tracking-widest" />
            </div>
            <div>
              <Label htmlFor="new-password">New password</Label>
              <Input id="new-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" className="h-11" />
              <PasswordStrength password={password} email={email} />
            </div>
          </div>
          <FormError text={error} />
          <Button type="submit" size="lg" className="mt-6 w-full shadow-cta" disabled={busy}>
            {busy ? 'Please wait…' : 'Save password'}
          </Button>
        </form>
      )}
      <Link href={LOGIN[portal]} className="mt-4 inline-block text-caption font-medium text-brand-700 hover:underline">
        Back to sign in
      </Link>
    </AuthFrame>
  )
}
