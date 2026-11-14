'use client'
import Image from 'next/image'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { useSessionHydrated } from '@/hooks/useHydrated'
import { LIVE } from '@/lib/api/config'
import { errorText } from '@/lib/api/errors'
import { requestPasswordCode, resetPassword, signInLive, verifyCodeLive } from '@/lib/api/session'
import { login } from '@/services/auth.service'
import { useSessionStore } from '@/store/session.store'
import { visibleNav } from '@/components/layout/nav'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function LoginScreen() {
  const router = useRouter()
  const params = useSearchParams()
  const hydrated = useSessionHydrated()
  const session = useSessionStore((s) => s.session)
  const signIn = useSessionStore((s) => s.signIn)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)
  /** Live: 'code' after a two-factor sign-in; 'reset-email' / 'reset-code' to set or reset a password. */
  const [step, setStep] = useState<'password' | 'code' | 'reset-email' | 'reset-code'>('password')
  const [code, setCode] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [notice, setNotice] = useState<string | null>(null)

  const next = params.get('next')
  // Without a ?next=, the first screen this admin may open (support staff have no dashboard).
  const target = next && next.startsWith('/') && !next.startsWith('//') ? next : (session ? (visibleNav()[0]?.items[0]?.href ?? '/notifications') : '/dashboard')

  useEffect(() => {
    if (hydrated && session) router.replace(target)
  }, [hydrated, session, router, target])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const found: typeof errors = {}
    if (!email.trim()) found.email = 'Enter your work email.'
    else if (!EMAIL.test(email.trim())) found.email = 'That email address doesn’t look right.'
    if (!password) found.password = 'Enter your password.'
    else if (password.length < 8) found.password = 'Password must be at least 8 characters.'
    setErrors(found)
    if (Object.keys(found).length) return
    setBusy(true)
    try {
      if (!LIVE) signIn(await login(email.trim(), password))
      else {
        const result = await signInLive(email.trim(), password)
        if (!result.done) {
          setStep('code')
          setNotice(`We emailed a ${result.otp.codeLength}-digit code to ${email.trim()}.`)
          setBusy(false)
        }
      }
    } catch (err) {
      setErrors({ form: errorText(err) })
      setBusy(false)
    }
  }

  /** Live: the second step, and setting or resetting a password with an emailed code. */
  async function submitCode(e: React.FormEvent) {
    e.preventDefault()
    if (!/^\d{4,8}$/.test(code.trim())) return setErrors({ form: 'Enter the code from the email.' })
    if (step === 'reset-code' && newPassword.length < 8) return setErrors({ form: 'Choose a password of at least 8 characters.' })
    setErrors({})
    setBusy(true)
    try {
      if (step === 'code') await verifyCodeLive(email.trim(), code.trim())
      else {
        await resetPassword(email.trim(), code.trim(), newPassword)
        setStep('password')
        setPassword('')
        setCode('')
        setNotice('Password saved. Sign in with your new password.')
        setBusy(false)
      }
    } catch (err) {
      setErrors({ form: errorText(err) })
      setBusy(false)
    }
  }

  async function sendResetCode(e: React.FormEvent) {
    e.preventDefault()
    if (!EMAIL.test(email.trim())) return setErrors({ email: 'Enter your work email.' })
    setErrors({})
    setBusy(true)
    try {
      await requestPasswordCode(email.trim())
      setStep('reset-code')
      setNotice(`If ${email.trim()} has an admin account, a code is on its way.`)
    } catch (err) {
      setErrors({ form: errorText(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="grid grid-cols-1 min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="flex items-center justify-center p-6">
        {step !== 'password' ? (
          <form onSubmit={step === 'reset-email' ? sendResetCode : submitCode} noValidate className="w-full max-w-sm">
            <Image src="/brand/kdc-wordmark.png" alt="KDC+" width={112} height={32} style={{ width: 112, height: 'auto' }} priority />
            <h1 className="mt-7 font-display text-title-lg text-ink-900">{step === 'code' ? 'Check your email' : 'Set or reset your password'}</h1>
            <p className="mt-1 text-body-sm text-ink-500">
              {step === 'code' ? 'Two-step sign-in is on for this account.' : step === 'reset-email' ? 'New admins set their first password here too. We’ll email you a code.' : 'Enter the code from the email and choose a password.'}
            </p>
            {notice ? <p className="mt-4 rounded-chip bg-brand-50 px-3 py-2 text-caption text-brand-800">{notice}</p> : null}
            <div className="mt-6 space-y-4">
              {step === 'reset-email' ? (
                <div>
                  <Label htmlFor="email">Work email</Label>
                  <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@kdcplus.in" aria-invalid={Boolean(errors.email)} className="h-11" />
                  {errors.email ? <p className="mt-1 text-caption text-critical-700">{errors.email}</p> : null}
                </div>
              ) : (
                <div>
                  <Label htmlFor="code">Code</Label>
                  <Input id="code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="6-digit code" className="h-11 tracking-widest" />
                </div>
              )}
              {step === 'reset-code' ? (
                <div>
                  <Label htmlFor="new-password">New password</Label>
                  <Input id="new-password" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="At least 8 characters" className="h-11" />
                </div>
              ) : null}
            </div>
            {errors.form ? <p role="alert" className="mt-3 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">{errors.form}</p> : null}
            <Button type="submit" size="lg" className="mt-6 w-full shadow-cta" disabled={busy}>
              {busy ? 'Please wait…' : step === 'code' ? 'Verify and sign in' : step === 'reset-email' ? 'Email me a code' : 'Save password'}
            </Button>
            <button type="button" onClick={() => { setStep('password'); setErrors({}); setNotice(null) }} className="mt-4 text-caption font-medium text-brand-700 hover:underline">
              Back to sign in
            </button>
          </form>
        ) : (
        <form onSubmit={submit} noValidate className="w-full max-w-sm">
          <Image src="/brand/kdc-wordmark.png" alt="KDC+" width={112} height={32} style={{ width: 112, height: 'auto' }} priority />
          <h1 className="mt-7 font-display text-title-lg text-ink-900">Sign in to Admin</h1>
          <p className="mt-1 text-body-sm text-ink-500">The operations console for KDC+ consultations, pharmacy, diagnostics and membership.</p>

          <div className="mt-6 space-y-4">
            <div>
              <Label htmlFor="email">Work email</Label>
              <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@kdcplus.in" aria-invalid={Boolean(errors.email)} className="h-11" />
              {errors.email ? <p className="mt-1 text-caption text-critical-700">{errors.email}</p> : null}
            </div>
            <div>
              <Label htmlFor="password">Password</Label>
              <div className="relative">
                <Input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" aria-invalid={Boolean(errors.password)} className="h-11 pr-10" />
                <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute top-1/2 right-3 -translate-y-1/2 text-ink-300 hover:text-ink-600">
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              {errors.password ? <p className="mt-1 text-caption text-critical-700">{errors.password}</p> : null}
            </div>
          </div>

          {errors.form ? <p role="alert" className="mt-3 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">{errors.form}</p> : null}

          <Button type="submit" size="lg" className="mt-6 w-full shadow-cta" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
          {LIVE ? (
            <>
              {notice ? <p className="mt-3 rounded-chip bg-brand-50 px-3 py-2 text-caption text-brand-800">{notice}</p> : null}
              <button type="button" onClick={() => { setStep('reset-email'); setErrors({}); setNotice(null) }} className="mt-4 text-caption font-medium text-brand-700 hover:underline">
                Forgot password, or new here?
              </button>
            </>
          ) : (
            <p className="mt-4 flex items-start gap-2 text-caption text-ink-400">
              <ShieldCheck className="mt-px size-3.5 shrink-0" />
              Demo environment with fictional data. Any valid email and a password of 8 or more characters will sign you in.
            </p>
          )}
        </form>
        )}
      </section>
      <aside className="relative hidden items-end overflow-hidden bg-brand-950 p-12 lg:flex">
        <svg aria-hidden viewBox="0 0 800 300" preserveAspectRatio="none" className="absolute inset-x-0 top-1/3 h-48 w-full text-brand-500/50">
          <polyline fill="none" stroke="currentColor" strokeWidth="2" points="0,150 240,150 270,110 300,190 330,40 360,250 390,150 430,130 460,150 800,150" />
        </svg>
        <div className="relative max-w-md">
          <p className="font-display text-title-xl text-white">One console for every consultation, order and payout.</p>
          <p className="mt-3 text-body text-brand-200">Consultations, pharmacy, diagnostics and KDC+ Plus membership, run from one place.</p>
        </div>
      </aside>
    </main>
  )
}
