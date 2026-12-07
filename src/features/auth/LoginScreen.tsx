'use client'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { ChevronRight, Eye, EyeOff, MessageSquareText, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { emailOrPhoneInput } from '@/lib/phone'
import { useSessionHydrated } from '@/hooks/useHydrated'
import { LIVE } from '@/lib/api/config'
import { errorText } from '@/lib/api/errors'
import { requestPatientOtp, signInLive, takeSignedOutReason, verifyCodeLive, verifyPatientOtp } from '@/lib/api/session'
import { FORGOT, LOGIN, PORTAL_HOME, safeNext, type PortalKind } from '@/lib/portal'
import { login } from '@/services/auth.service'
import { kindOf, useSessionStore } from '@/store/session.store'
import { visibleNav } from '@/components/layout/nav'
import { AuthFrame, FormError, Notice } from './AuthFrame'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const MOBILE = /^[6-9]\d{9}$/
/** The clock, outside render (only event handlers and effects read it). */
const clock = () => Date.now()

/** "+91 98765-43210", "09876543210" → "9876543210"; anything else unchanged (digits only). */
const mobileDigits = (v: string) => v.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '')
/** What was typed: an email, a mobile number, or neither yet. */
function identify(raw: string): { kind: 'email'; value: string } | { kind: 'mobile'; value: string } | null {
  const v = raw.trim()
  if (v.includes('@')) return EMAIL.test(v) ? { kind: 'email', value: v.toLowerCase() } : null
  const digits = mobileDigits(v)
  return MOBILE.test(digits) && /^[\d\s()+-]+$/.test(v) ? { kind: 'mobile', value: digits } : null
}
/** Looks like the start of a phone number (so the patient option can show). */
const looksLikeMobile = (raw: string) => /^[\d\s()+-]{6,}$/.test(raw.trim())

/** Where to go after sign-in: the requested page when it is in this portal (see safeNext), else the portal's home. */
export function targetFor(kind: PortalKind, next: string | null): string {
  const safe = safeNext(next, kind)
  if (safe) return safe
  // KDC+ team: the first screen this admin may open (support staff have no dashboard).
  if (kind === 'admin') return visibleNav()[0]?.items[0]?.href ?? '/notifications'
  return PORTAL_HOME[kind]
}

/** Signed in to this portal already (or just now): on to the requested page. */
function useOnwards(kind: PortalKind) {
  const router = useRouter()
  const params = useSearchParams()
  const hydrated = useSessionHydrated()
  const session = useSessionStore((s) => s.session)
  const next = params.get('next')
  useEffect(() => {
    if (hydrated && session && kindOf(session) === kind) router.replace(targetFor(kind, next))
  }, [hydrated, session, router, next, kind])
}

/**
 * /login: one sign-in page for everyone on the web panel.
 * - KDC+ team (Super Admin and staff) and pharmacy partners (owners and staff):
 *   email or mobile number and password. The account decides where it lands: the
 *   Admin console or the Partner portal, each with its own session.
 * - Patients: their mobile number and an SMS code, then My KDC+.
 */
export function LoginScreen() {
  const signIn = useSessionStore((s) => s.signIn)
  useOnwards('admin')
  return (
    <AuthFrame portal="admin" footer={<p>New pharmacy partner or team member? Open the invitation link from your email to set your password.</p>}>
      <SignInForm onDemoSignIn={async (email, password) => signIn(await login(email, password))} />
    </AuthFrame>
  )
}

/** Old addresses (/partner/login, /my/login): everyone signs in on /login now; the requested page and notices carry over. */
export function ForwardToLogin() {
  const params = useSearchParams()
  useEffect(() => {
    const query = params.toString()
    window.location.replace(query ? `${LOGIN.admin}?${query}` : LOGIN.admin)
  }, [params])
  return null
}
export const PartnerLoginScreen = ForwardToLogin

type Step = { kind: 'credentials' } | { kind: 'team-code'; email: string; codeLength: number; resendAt: number } | { kind: 'patient-code'; mobile: string; codeLength: number; resendAt: number }

/** The sign-in steps: credentials, then (only when needed) the team's emailed code or the patient's SMS code. */
function SignInForm({ onDemoSignIn }: { onDemoSignIn?: (email: string, password: string) => Promise<void> }) {
  const router = useRouter()
  const params = useSearchParams()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [errors, setErrors] = useState<{ identifier?: string; password?: string; form?: string }>({})
  const [busy, setBusy] = useState<false | 'password' | 'patient'>(false)
  const [step, setStep] = useState<Step>({ kind: 'credentials' })
  // The server's reason when a session was just ended on a 401/403 (e.g. a deactivated pharmacy account), shown once.
  const [notice, setNotice] = useState<string | null>(() => takeSignedOutReason() ?? (params.get('reset') === '1' ? 'Password saved. Sign in with your new password.' : null))

  /** Signed in: the page that was asked for when it belongs to this account's portal, else that portal's home. */
  const onwards = (kind: PortalKind) => router.replace(targetFor(kind, params.get('next')))
  const back = () => {
    setStep({ kind: 'credentials' })
    setErrors({})
    setNotice(null)
    setBusy(false)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const id = identify(identifier)
    const found: typeof errors = {}
    if (!identifier.trim()) found.identifier = 'Enter your email or mobile number.'
    else if (!id) found.identifier = identifier.includes('@') ? 'That email address doesn’t look right.' : 'Enter a valid 10-digit mobile number or an email.'
    if (!password) found.password = id?.kind === 'mobile' ? 'Enter your password, or get a code by SMS if you’re a patient.' : 'Enter your password.'
    else if (password.length < 8) found.password = 'Password must be at least 8 characters.'
    setErrors(found)
    if (Object.keys(found).length || !id) return
    setBusy('password')
    try {
      if (!LIVE) return await onDemoSignIn?.(id.value, password)
      const result = await signInLive(id.value, password)
      if (result.done) return onwards(result.kind)
      setStep({ kind: 'team-code', email: result.email, codeLength: result.otp.codeLength, resendAt: clock() + result.otp.resendAfterSeconds * 1000 })
      setNotice(`We emailed a ${result.otp.codeLength}-digit code to ${result.email}.`)
      setBusy(false)
    } catch (err) {
      setErrors({ form: errorText(err) })
      setBusy(false)
    }
  }

  /** Team: a new emailed code, by signing in again with the email or mobile and password still typed. */
  async function resendTeamCode() {
    const id = identify(identifier)
    if (!id) return back()
    const result = await signInLive(id.value, password)
    if (result.done) return onwards(result.kind)
    setStep({ kind: 'team-code', email: result.email, codeLength: result.otp.codeLength, resendAt: clock() + result.otp.resendAfterSeconds * 1000 })
    setNotice(`We emailed a new ${result.otp.codeLength}-digit code to ${result.email}.`)
  }

  /** Patients: an SMS code to the number typed above. */
  async function sendPatientCode() {
    const digits = mobileDigits(identifier)
    if (!MOBILE.test(digits)) return setErrors({ identifier: 'Enter your 10-digit mobile number.' })
    setErrors({})
    setBusy('patient')
    try {
      const r = await requestPatientOtp(digits)
      setStep({ kind: 'patient-code', mobile: digits, codeLength: r.codeLength, resendAt: clock() + r.resendAfterSeconds * 1000 })
      setNotice(null)
    } catch (err) {
      setErrors({ form: errorText(err) })
    } finally {
      setBusy(false)
    }
  }

  if (step.kind === 'team-code') {
    return <TeamCodeStep key={step.resendAt} email={step.email} codeLength={step.codeLength} resendAt={step.resendAt} notice={notice} onBack={back} onResend={resendTeamCode} onDone={() => onwards('admin')} />
  }
  if (step.kind === 'patient-code') {
    return <PatientCodeStep mobile={step.mobile} codeLength={step.codeLength} resendAt={step.resendAt} onBack={back} onResent={(resendAt) => setStep({ ...step, resendAt })} onDone={() => onwards('patient')} />
  }

  const mobileTyped = looksLikeMobile(identifier)
  return (
    <form onSubmit={submit} noValidate>
      <h1 className="mt-2 font-display text-title-lg text-ink-900">Sign in to KDC+</h1>
      <p className="mt-1 text-body-sm text-ink-500">For the KDC+ team, pharmacy partners and patients. We’ll open the right place for your account.</p>
      {notice ? <Notice>{notice}</Notice> : null}
      <div className="mt-6 space-y-4">
        <div>
          <Label htmlFor="identifier">Email or mobile number</Label>
          <Input
            id="identifier"
            type="text"
            inputMode={mobileTyped ? 'tel' : 'email'}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={identifier}
            onChange={(e) => setIdentifier(emailOrPhoneInput(e.target.value))}
            placeholder="you@kdcplus.in or 98765 43210"
            aria-invalid={Boolean(errors.identifier)}
            aria-describedby={errors.identifier ? 'identifier-error' : undefined}
            className="h-11"
            autoFocus
          />
          {errors.identifier ? <p id="identifier-error" className="mt-1 text-caption text-critical-700">{errors.identifier}</p> : null}
        </div>
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <Label htmlFor="password">Password</Label>
            {LIVE ? (
              <Link href={FORGOT.admin!} className="text-caption font-medium text-brand-700 hover:underline">
                Forgot password, or new here?
              </Link>
            ) : null}
          </div>
          <div className="relative">
            <Input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? 'password-error' : undefined} className="h-11 pr-10" />
            <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute top-1/2 right-3 -translate-y-1/2 text-ink-300 hover:text-ink-600">
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          {errors.password ? <p id="password-error" className="mt-1 text-caption text-critical-700">{errors.password}</p> : null}
        </div>
      </div>
      <FormError text={errors.form} />
      <Button type="submit" size="lg" className="mt-6 w-full shadow-cta" disabled={Boolean(busy)}>
        {busy === 'password' ? 'Signing in…' : 'Sign in'}
      </Button>
      {LIVE && mobileTyped ? (
        <div className="mt-4 rounded-ctl border border-ink-100 bg-white p-3">
          <p className="text-caption text-ink-500">Patient? You don’t need a password.</p>
          <Button type="button" variant="secondary" className="mt-2 w-full" disabled={Boolean(busy)} onClick={() => void sendPatientCode()}>
            <MessageSquareText />
            {busy === 'patient' ? 'Sending code…' : 'Get a code by SMS'}
          </Button>
        </div>
      ) : null}
      {!LIVE ? (
        <p className="mt-4 flex items-start gap-2 text-caption text-ink-400">
          <ShieldCheck className="mt-px size-3.5 shrink-0" />
          Demo environment with fictional data. Any valid email and a password of 8 or more characters will sign you in.
        </p>
      ) : null}
      {LIVE ? (
        <Link href={params.get('next') ? `${LOGIN.patient}?next=${encodeURIComponent(params.get('next')!)}` : LOGIN.patient} className="mt-4 flex items-center justify-between gap-3 rounded-ctl bg-brand-50 px-3 py-2.5 text-body-sm text-ink-700 hover:bg-brand-100">
          <span><span className="font-semibold text-ink-900">Patient?</span> Sign in or create an account with your mobile number</span>
          <ChevronRight className="size-4 shrink-0 text-brand-600" />
        </Link>
      ) : null}
      <p className="mt-4 text-center text-caption text-ink-500">
        By continuing you agree to our{' '}
        <Link href="/legal/terms" className="font-medium text-brand-700 hover:underline">Terms of Use</Link> and{' '}
        <Link href="/legal/privacy-policy" className="font-medium text-brand-700 hover:underline">Privacy Policy</Link>.
      </p>
    </form>
  )
}

/** The KDC+ team's second step when two-step sign-in is on: the code emailed to the account. */
function TeamCodeStep({ email, codeLength, resendAt, notice, onBack, onResend, onDone }: { email: string; codeLength: number; resendAt: number; notice: string | null; onBack: () => void; onResend: () => Promise<void>; onDone: () => void }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000))

  useEffect(() => {
    if (resendAt <= Date.now()) return
    const t = setInterval(() => {
      const at = Date.now()
      setNow(at)
      if (at >= resendAt) clearInterval(t)
    }, 1000)
    return () => clearInterval(t)
  }, [resendAt])

  async function resend() {
    setBusy(true)
    setError(null)
    try {
      await onResend()
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!/^\d{4,8}$/.test(code.trim())) return setError('Enter the code from the email.')
    setError(null)
    setBusy(true)
    try {
      await verifyCodeLive(email, code.trim())
      onDone()
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} noValidate>
      <h1 className="mt-2 font-display text-title-lg text-ink-900">Check your email</h1>
      <p className="mt-1 text-body-sm text-ink-500">Two-step sign-in is on for this account.</p>
      {notice ? <Notice>{notice}</Notice> : null}
      <div className="mt-6">
        <Label htmlFor="code">Code</Label>
        <Input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={codeLength} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder={`${codeLength}-digit code`} className="h-11 tracking-widest" autoFocus />
      </div>
      <FormError text={error} />
      <Button type="submit" size="lg" className="mt-6 w-full shadow-cta" disabled={busy}>
        {busy ? 'Please wait…' : 'Verify and sign in'}
      </Button>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-caption">
        <button type="button" onClick={onBack} className="font-medium text-brand-700 hover:underline">
          Back to sign in
        </button>
        {wait > 0 ? (
          <span className="tnum text-ink-400" aria-live="polite">Resend code in {wait}s</span>
        ) : (
          <button type="button" onClick={resend} disabled={busy} className="font-medium text-brand-700 hover:underline disabled:opacity-50">
            Resend code
          </button>
        )}
      </div>
    </form>
  )
}

/** Patients: the SMS code sent to their number (as in the KDC+ app), then My KDC+. */
function PatientCodeStep({ mobile, codeLength, resendAt, onBack, onResent, onDone }: { mobile: string; codeLength: number; resendAt: number; onBack: () => void; onResent: (resendAt: number) => void; onDone: () => void }) {
  const [code, setCode] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000))

  useEffect(() => {
    if (resendAt <= Date.now()) return
    const t = setInterval(() => {
      const at = Date.now()
      setNow(at)
      if (at >= resendAt) clearInterval(t)
    }, 1000)
    return () => clearInterval(t)
  }, [resendAt])

  async function verify(e: React.FormEvent) {
    e.preventDefault()
    if (code.length !== codeLength) return setError(`Enter the ${codeLength}-digit code.`)
    setError(undefined)
    setBusy(true)
    try {
      await verifyPatientOtp(mobile, code)
      onDone()
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  async function resend() {
    setBusy(true)
    try {
      const r = await requestPatientOtp(mobile)
      const at = clock()
      setNow(at)
      onResent(at + r.resendAfterSeconds * 1000)
      setCode('')
      setError(undefined)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={verify} noValidate>
      <h1 className="mt-2 font-display text-title-lg text-ink-900">Enter the code</h1>
      <p className="mt-1 text-body-sm text-ink-500">
        We sent a {codeLength}-digit code by SMS to <span className="tnum font-medium text-ink-700">+91 {mobile.slice(0, 5)} {mobile.slice(5)}</span>. You’ll see your appointments, prescriptions, reports, orders and invoices.
      </p>
      <div className="mt-6">
        <Label htmlFor="otp">{codeLength}-digit code</Label>
        <Input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={codeLength} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, codeLength))} placeholder={'•'.repeat(codeLength)} aria-invalid={Boolean(error)} className="tnum h-11 text-center text-title-sm tracking-[0.5em]" autoFocus />
      </div>
      <FormError text={error} />
      <Button type="submit" size="lg" className="mt-6 w-full shadow-cta" disabled={busy}>
        {busy ? 'Verifying…' : 'Verify and sign in'}
      </Button>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-caption">
        <button type="button" onClick={onBack} className="font-medium text-brand-700 hover:underline">
          Change number
        </button>
        {wait > 0 ? (
          <span className="tnum text-ink-400" aria-live="polite">Resend code in {wait}s</span>
        ) : (
          <button type="button" onClick={() => void resend()} disabled={busy} className="font-medium text-brand-700 hover:underline disabled:opacity-50">
            Resend code
          </button>
        )}
      </div>
    </form>
  )
}
