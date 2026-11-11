'use client'
import Image from 'next/image'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { useSessionHydrated } from '@/hooks/useHydrated'
import { login } from '@/services/auth.service'
import { useSessionStore } from '@/store/session.store'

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

  const next = params.get('next')
  const target = next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard'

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
      signIn(await login(email.trim(), password))
    } catch (err) {
      setErrors({ form: (err as Error).message })
      setBusy(false)
    }
  }

  return (
    <main className="grid grid-cols-1 min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="flex items-center justify-center p-6">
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
          <p className="mt-4 flex items-start gap-2 text-caption text-ink-400">
            <ShieldCheck className="mt-px size-3.5 shrink-0" />
            Demo environment with fictional data. Any valid email and a password of 8 or more characters will sign you in.
          </p>
        </form>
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
