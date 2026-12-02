'use client'
/**
 * /my/login: patients sign in or create an account with their mobile number and an SMS code,
 * the same flow as the KDC+ app (Login → OTP → Profile setup). A new number becomes an
 * account once verified; My KDC+ then opens the 3-step profile setup (/my/welcome) until it's done.
 * The KDC+ team and pharmacy partners sign in on /login.
 */
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, EyeOff, Lock, ShieldCheck, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSessionHydrated } from '@/hooks/useHydrated'
import { LIVE } from '@/lib/api/config'
import { ApiError, errorText } from '@/lib/api/errors'
import { requestPatientOtp, verifyPatientOtp } from '@/lib/api/session'
import { phoneInput } from '@/lib/phone'
import { LOGIN, safeNext } from '@/lib/portal'
import { cn } from '@/lib/utils'
import { kindOf, useSessionStore } from '@/store/session.store'
import { AuthFrame, DemoOnlyNotice, FormError } from './AuthFrame'

const MOBILE = /^[6-9]\d{9}$/
type Mode = 'signin' | 'register'

/** Why a 10-digit number isn't a mobile number yet (null when it is). */
function mobileProblem(m: string): string | null {
  if (!m) return 'Enter your mobile number'
  if (m.length < 10) return 'Enter all 10 digits of your mobile number'
  if (!MOBILE.test(m)) return 'Indian mobile numbers start with 6, 7, 8 or 9'
  return null
}
/** "98490 42187" while typing, as on a phone. */
const spaced = (m: string) => (m.length > 5 ? `${m.slice(0, 5)} ${m.slice(5)}` : m)
/** "+91 98XXX XX187": enough to recognise the number. */
const masked = (m: string) => `+91 ${m.slice(0, 2)}XXX XX${m.slice(7)}`
/** The server's per-number resend wait (a code was sent moments ago and still works), as opposed to the general rate limit. */
const RESEND_WAIT = /wait (\d+) seconds? before requesting another code/i
/** The code last sent from this tab and not used yet (number and length), so a reload can go straight back to entering it. */
const SENT_KEY = 'kdc-my-otp-sent'
function remember(mobile: string, codeLength: number) {
  try {
    window.sessionStorage.setItem(SENT_KEY, JSON.stringify({ mobile, codeLength }))
  } catch {
    // Storage blocked: the default length is used.
  }
}
function forget() {
  try {
    window.sessionStorage.removeItem(SENT_KEY)
  } catch {
    // Nothing kept.
  }
}
function recalled(mobile: string): number | null {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(SENT_KEY) ?? 'null') as { mobile?: string; codeLength?: number } | null
    return v?.mobile === mobile && v.codeLength ? v.codeLength : null
  } catch {
    return null
  }
}
/** "01:05" for 65 seconds (the server's resend wait can be minutes). */
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

export function PatientAuthScreen() {
  const router = useRouter()
  const params = useSearchParams()
  const hydrated = useSessionHydrated()
  const session = useSessionStore((s) => s.session)
  const next = safeNext(params.get('next'), 'patient')
  const [mode, setMode] = useState<Mode>(params.get('mode') === 'register' ? 'register' : 'signin')
  const [step, setStep] = useState<{ kind: 'mobile' } | { kind: 'code'; mobile: string; codeLength: number; resendAt: number }>({ kind: 'mobile' })

  // Signed in already (or just now): My KDC+, which opens profile setup first for a new account.
  useEffect(() => {
    if (hydrated && session && kindOf(session) === 'patient') router.replace(next ?? '/my')
  }, [hydrated, session, router, next])

  return (
    <AuthFrame
      portal="patient"
      footer={
        <p>
          Pharmacy partner or on the KDC+ team?{' '}
          <Link href={LOGIN.admin} className="font-medium text-brand-700 hover:underline">Sign in here</Link>
        </p>
      }
    >
      {!LIVE ? (
        <DemoOnlyNotice what="Patient sign-in by SMS code" />
      ) : step.kind === 'mobile' ? (
        <MobileStep
          mode={mode}
          onMode={setMode}
          onSent={(mobile, codeLength, resendAfterSeconds) => setStep({ kind: 'code', mobile, codeLength, resendAt: Date.now() + resendAfterSeconds * 1000 })}
        />
      ) : (
        <CodeStep
          mode={mode}
          mobile={step.mobile}
          codeLength={step.codeLength}
          resendAt={step.resendAt}
          onBack={() => setStep({ kind: 'mobile' })}
          onResent={(resendAt) => setStep({ ...step, resendAt })}
        />
      )}
    </AuthFrame>
  )
}

/* ------------------------------------------------------------ 1. mobile number */

function MobileStep({ mode, onMode, onSent }: { mode: Mode; onMode: (m: Mode) => void; onSent: (mobile: string, codeLength: number, resendAfterSeconds: number) => void }) {
  const [mobile, setMobile] = useState('')
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const lastSent = useRef<{ mobile: string; codeLength: number } | null>(null)
  const registering = mode === 'register'
  const problem = mobileProblem(mobile)
  const shown = touched ? problem : null

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (problem) return
    setError(null)
    setBusy(true)
    try {
      const r = await requestPatientOtp(mobile)
      lastSent.current = { mobile, codeLength: r.codeLength }
      remember(mobile, r.codeLength)
      onSent(mobile, r.codeLength, r.resendAfterSeconds)
    } catch (err) {
      // A code this tab sent moments ago (back from the code step, or a reload) still works: go on to
      // enter it, with the server's wait before another can be sent.
      // (Only a code this tab sent and hasn't used: after signing in, the code is spent and the wait message shows.)
      const wait = err instanceof ApiError && err.status === 429 ? RESEND_WAIT.exec(err.message) : null
      const unused = lastSent.current?.mobile === mobile ? lastSent.current.codeLength : recalled(mobile)
      if (wait && unused) return onSent(mobile, unused, Number(wait[1]))
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      {/* Sign in or create an account: one number-and-code flow; the choice sets the wording. */}
      <div role="tablist" aria-label="Sign in or create an account" className="mt-3 flex rounded-[14px] bg-ink-50 p-1">
        {(['signin', 'register'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => onMode(m)}
            className={cn('flex-1 rounded-[11px] py-2.5 text-body-sm font-bold transition-colors', mode === m ? 'bg-white text-ink-900 shadow-tile' : 'text-ink-500 hover:text-ink-700')}
          >
            {m === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        ))}
      </div>

      <h1 className="mt-6 font-display text-[30px] leading-[35px] font-extrabold tracking-[-0.7px] text-ink-900">{registering ? 'Create your account' : 'Welcome back'}</h1>
      <p className="mt-2 text-body text-ink-500">
        {registering
          ? 'Enter your mobile number. We’ll text you a code, then you set up your profile in 3 quick steps.'
          : 'Sign in with your mobile number. We’ll text you a code to verify it’s you.'}
      </p>

      <div className="mt-7">
        <label htmlFor="pt-mobile" className="block text-body-sm font-semibold text-ink-600">Mobile number</label>
        <div className={cn('mt-2 flex h-[58px] items-center rounded-ctl bg-white px-4 ring-[1.5px] ring-inset focus-within:ring-2', shown ? 'ring-critical-500' : 'ring-brand-600')}>
          <span className="mr-3 shrink-0 border-r border-ink-200 pr-3 font-display text-[17px] font-bold text-ink-900" title="KDC+ is available in India only">+91</span>
          <input
            id="pt-mobile"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            autoFocus
            value={spaced(mobile)}
            onChange={(e) => { setMobile(phoneInput(e.target.value)); setError(null) }}
            onBlur={() => mobile && setTouched(true)}
            placeholder="10-digit mobile number"
            aria-invalid={Boolean(shown)}
            aria-describedby={shown ? 'pt-mobile-error' : undefined}
            className="tnum h-full min-w-0 flex-1 bg-transparent font-display text-[19px] font-bold tracking-[0.5px] text-ink-900 outline-none placeholder:font-sans placeholder:text-[16px] placeholder:font-normal placeholder:tracking-normal placeholder:text-ink-300"
          />
          {!problem ? (
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-vital-600" aria-label="Valid number">
              <Check className="size-3.5 text-white" strokeWidth={3.4} />
            </span>
          ) : mobile ? (
            <span className="tnum shrink-0 text-caption font-semibold text-ink-400" aria-hidden>{mobile.length}/10</span>
          ) : null}
        </div>
        {shown ? <p id="pt-mobile-error" className="mt-1.5 text-caption text-critical-700">{shown}</p> : null}
      </div>
      <FormError text={error} />
      <Button type="submit" size="lg" className="mt-4 h-12 w-full shadow-cta" disabled={busy}>
        {busy ? 'Sending code…' : registering ? 'Create account' : 'Continue'}
      </Button>

      {registering ? (
        <div className="mt-6 flex items-start gap-3 rounded-tile bg-brand-50 p-3.5">
          <UserPlus className="mt-px size-4 shrink-0 text-brand-600" />
          <p className="flex-1 text-body-sm text-ink-600">
            Already on KDC+ with this number? You’ll simply be signed in.{' '}
            <button type="button" onClick={() => onMode('signin')} className="font-bold text-brand-600 hover:underline">Sign in instead</button>
          </p>
        </div>
      ) : (
        <button type="button" onClick={() => onMode('register')} className="mt-6 flex w-full items-center gap-3 rounded-tile bg-ink-50 p-3.5 text-left hover:bg-ink-100">
          <UserPlus className="size-4 shrink-0 text-ink-500" />
          <span className="flex-1 text-body-sm text-ink-600"><span className="font-semibold text-ink-900">New to KDC+?</span> Create an account</span>
          <ChevronLeft className="size-4 shrink-0 rotate-180 text-ink-400" />
        </button>
      )}

      {/* What the number is actually used for */}
      <div className="mt-8 flex items-center justify-center gap-5">
        {[
          { Icon: Lock, label: 'Encrypted' },
          { Icon: EyeOff, label: 'Never shared' },
          { Icon: ShieldCheck, label: 'No spam' },
        ].map(({ Icon, label }) => (
          <span key={label} className="flex items-center gap-1.5 text-caption font-medium text-ink-500">
            <Icon className="size-3.5 text-vital-600" />
            {label}
          </span>
        ))}
      </div>
      <p className="mt-4 text-center text-caption text-ink-400">
        Your number is used only to verify you and to send appointment updates. By continuing you agree to our{' '}
        <Link href="/legal/terms" className="font-semibold text-ink-600 hover:underline">Terms</Link> and{' '}
        <Link href="/legal/privacy-policy" className="font-semibold text-ink-600 hover:underline">Privacy Policy</Link>.
      </p>
    </form>
  )
}

/* ------------------------------------------------------------ 2. the SMS code */

function CodeStep({ mode, mobile, codeLength, resendAt, onBack, onResent }: { mode: Mode; mobile: string; codeLength: number; resendAt: number; onBack: () => void; onResent: (resendAt: number) => void }) {
  const [code, setCode] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [focused, setFocused] = useState(true)
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000))

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [resendAt])

  async function verify(e?: React.FormEvent) {
    e?.preventDefault()
    if (busy) return
    if (code.length !== codeLength) return setError(`Enter the ${codeLength}-digit code`)
    setError(null)
    setBusy(true)
    try {
      // The session is adopted; the screen above moves on to My KDC+ (profile setup first for a new account).
      await verifyPatientOtp(mobile, code)
      forget()
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  async function resend() {
    setError(null)
    setCode('')
    try {
      const r = await requestPatientOtp(mobile)
      remember(mobile, r.codeLength)
      setNow(Date.now())
      onResent(Date.now() + r.resendAfterSeconds * 1000)
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <form onSubmit={verify} noValidate>
      <button type="button" onClick={onBack} aria-label="Back" className="mt-3 flex size-10 items-center justify-center rounded-full bg-ink-50 text-ink-700 hover:bg-ink-100">
        <ChevronLeft className="size-5" />
      </button>
      {/* Step 2 of 3: number, code, profile (as in the app). */}
      <div className="mt-6 flex gap-1.5" aria-label={mode === 'register' ? 'Step 2 of 3' : undefined}>
        {[0, 1, 2].map((i) => <span key={i} className={cn('h-1 flex-1 rounded-full', i < 2 ? 'bg-brand-600' : 'bg-ink-100')} />)}
      </div>
      <h1 className="mt-5 font-display text-[29px] leading-[34px] font-extrabold tracking-[-0.7px] text-ink-900">Verification code</h1>
      <p className="mt-2 text-body text-ink-500">
        We sent a {codeLength}-digit code to <span className="tnum font-semibold text-ink-900">{masked(mobile)}</span>
      </p>
      <button type="button" onClick={onBack} className="mt-1.5 text-body-sm font-bold text-brand-600 hover:underline">Change mobile number</button>

      {/* One real input (SMS autofill, paste) drawn as boxes. */}
      <div className="relative mt-7">
        <div className="flex justify-between gap-2" aria-hidden>
          {Array.from({ length: codeLength }, (_, i) => {
            const active = focused && (i === code.length || (i === codeLength - 1 && code.length === codeLength))
            return (
              <span
                key={i}
                className={cn(
                  'tnum flex h-14 flex-1 items-center justify-center rounded-ctl bg-white font-display text-[22px] font-bold text-ink-900 ring-[1.5px] ring-inset',
                  error ? 'ring-critical-500' : active ? 'ring-brand-600' : code[i] ? 'ring-ink-300' : 'ring-ink-100',
                )}
              >
                {code[i] ?? ''}
              </span>
            )
          })}
        </div>
        <input
          id="pt-otp"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          aria-label={`${codeLength}-digit code`}
          aria-invalid={Boolean(error)}
          maxLength={codeLength}
          value={code}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '').slice(0, codeLength)
            setCode(v)
            setError(null)
          }}
          className="absolute inset-0 h-full w-full cursor-text opacity-0"
        />
      </div>
      <FormError text={error} />

      <div className="mt-5 flex items-center justify-between">
        <span className="text-body-sm text-ink-400" aria-live="polite">
          {wait > 0 ? <>Resend code in <span className="tnum font-bold text-ink-800">{mmss(wait)}</span></> : 'Didn’t get the code?'}
        </span>
        <button type="button" onClick={() => void resend()} disabled={wait > 0} className={cn('text-body-sm font-bold', wait > 0 ? 'text-ink-300' : 'text-brand-600 hover:underline')}>
          Resend
        </button>
      </div>

      <Button type="submit" size="lg" className="mt-7 h-12 w-full shadow-cta" disabled={busy}>
        {busy ? 'Verifying…' : 'Verify & Continue'}
      </Button>

      <div className="mt-6 flex items-start gap-2.5 rounded-tile bg-brand-50 p-3.5">
        <ShieldCheck className="mt-px size-4 shrink-0 text-brand-600" />
        <p className="text-body-sm text-brand-700">KDC+ will never ask for this code over a call, SMS or email. Do not share it with anyone.</p>
      </div>
    </form>
  )
}
