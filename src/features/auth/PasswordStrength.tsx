'use client'
import { cn } from '@/lib/utils'

/**
 * A hint while choosing a password. The server's policy decides (length, no
 * leading or trailing space, not containing the email name or mobile); this only
 * mirrors it and nudges towards longer, mixed passwords.
 */
export function passwordProblems(password: string, opts: { email?: string | null; mobile?: string | null; minLength?: number; maxLength?: number } = {}): string[] {
  const min = opts.minLength ?? 8
  const max = opts.maxLength ?? 128
  const out: string[] = []
  if (password.length < min) out.push(`At least ${min} characters`)
  if (password.length > max) out.push(`At most ${max} characters`)
  if (password && password.trim() !== password) out.push('No space at the start or end')
  const name = opts.email?.split('@')[0]?.toLowerCase() ?? ''
  const lower = password.toLowerCase()
  if ((name.length >= 4 && lower.includes(name)) || (opts.mobile && lower.includes(opts.mobile))) out.push('Not your email or mobile number')
  return out
}

function score(password: string): 0 | 1 | 2 | 3 {
  if (password.length < 8) return 0
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length
  if (password.length >= 14 && kinds >= 3) return 3
  if (password.length >= 10 && kinds >= 2) return 2
  return 1
}

const LABEL = ['Too short', 'Weak', 'Good', 'Strong'] as const
const TONE = ['bg-ink-100', 'bg-caution-500', 'bg-brand-500', 'bg-vital-500'] as const

export function PasswordStrength({ password, email, mobile, minLength, maxLength }: { password: string; email?: string | null; mobile?: string | null; minLength?: number; maxLength?: number }) {
  if (!password) return <p className="mt-1 text-caption text-ink-400">At least {minLength ?? 8} characters. Longer is stronger; mix words, numbers and symbols.</p>
  const s = score(password)
  const problems = passwordProblems(password, { email, mobile, minLength, maxLength })
  return (
    <div className="mt-1.5" aria-live="polite">
      <div className="flex gap-1" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span key={i} className={cn('h-1 flex-1 rounded-full', s >= i ? TONE[s] : 'bg-ink-50')} />
        ))}
      </div>
      <p className="mt-1 text-caption text-ink-500">
        Strength: <span className="font-medium text-ink-700">{LABEL[s]}</span>
        {problems.length ? <span className="text-critical-700"> · {problems.join(' · ')}</span> : null}
      </p>
    </div>
  )
}
