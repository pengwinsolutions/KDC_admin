'use client'
/**
 * Profile setup after a new number is verified, the same 3 steps as the KDC+ app's registration:
 * 1. About you (name, date of birth, gender), 2. Health and contact (blood group, email: both
 * optional), 3. Review and consent, then "Create my account". Nothing else in My KDC+ opens until
 * it's saved (ProfileGate). The first save carries the consent the server requires, with the version of
 * the itemised notice that was shown: without the notice nobody can consent.
 */
import { useRouter, useSearchParams } from 'next/navigation'
import { Fragment, useEffect, useState } from 'react'
import { BadgeCheck, Check, ChevronLeft, ChevronRight, EyeOff, HeartPulse, Loader2, Lock, ShieldCheck, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { safeNext } from '@/lib/portal'
import { cn } from '@/lib/utils'
import { getMe } from '@/services/portal/patient'
import { displayBlood, emailError, getConsentNotice, holderDobError, minDobIst, nameError, saveProfile, titleCase, todayIst, type ProfileInput } from '@/services/portal/patient-account'
import { useSessionStore } from '@/store/session.store'
import { CardSkeleton } from '../ui/premium'
import { ChoiceChips, Field } from '../common'
import { BLOOD_OPTIONS, GENDER_OPTIONS, serverErrors } from './forms'
import { adoptMe } from './session'

const STEPS = [
  { title: 'About you', hint: 'Takes about a minute. Doctors see this before your consultation.', heading: 'About you', body: 'Your name as on a government ID, so prescriptions and reports carry it correctly.', Icon: UserRound },
  { title: 'Health', hint: 'Optional details that help in an emergency.', heading: 'Health and contact', body: 'Both are optional and can be added later from your profile.', Icon: HeartPulse },
  { title: 'Consent', hint: 'Check your details and agree to secure storage.', heading: 'Review and consent', body: 'Your consent lets KDC+ keep your health records for your care.', Icon: BadgeCheck },
] as const

/** "1990-03-12" → "12 Mar 1990". */
const longDate = (d: string) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

export function WelcomeScreen() {
  const router = useRouter()
  const params = useSearchParams()
  const next = safeNext(params.get('next'), 'patient') ?? '/my'
  const completed = useSessionStore((s) => s.session?.profileCompleted !== false)
  const [loaded, setLoaded] = useState(false)
  const [step, setStep] = useState<0 | 1 | 2>(0)
  const [p, setP] = useState<ProfileInput>({ name: '', dob: '', gender: '', email: '', bloodGroup: '' })
  const notice = useResource(getConsentNotice)
  const n = notice.data
  /** The notice version the box was ticked for: if a newer notice loads, it has to be ticked again. */
  const [consentTo, setConsentTo] = useState<string | null>(null)
  const consent = n !== null && consentTo === n.version
  const [tried, setTried] = useState<[boolean, boolean, boolean]>([false, false, false])
  const [server, setServer] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  // Already set up (say, the page was bookmarked): straight on.
  useEffect(() => {
    if (completed) router.replace(next)
  }, [completed, next, router])

  useEffect(() => {
    let live = true
    getMe()
      .then((me) => {
        if (!live) return
        if (me.profileCompleted) adoptMe(me)
        setP({ name: me.name ?? '', dob: me.dob?.slice(0, 10) ?? '', gender: me.gender ?? '', email: me.email ?? '', bloodGroup: me.bloodGroup ?? '' })
      })
      .catch(() => undefined)
      .finally(() => live && setLoaded(true))
    return () => {
      live = false
    }
  }, [])

  const errs = [
    { name: nameError(p.name), dob: holderDobError(p.dob), gender: p.gender ? null : 'Select your gender' },
    { email: emailError(p.email) },
    { consent: consent ? null : 'Your consent is needed to store health information' },
  ] as const
  const bad = (i: 0 | 1 | 2) => Object.values(errs[i]).some(Boolean)
  const shown: Record<string, string | null | undefined> = { ...(tried[0] ? errs[0] : {}), ...(tried[1] ? errs[1] : {}), ...(tried[2] ? errs[2] : {}), ...server }
  const set = (patch: Partial<ProfileInput>) => {
    setP({ ...p, ...patch })
    setServer({})
  }
  const go = (s: 0 | 1 | 2) => {
    setStep(s)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const forward = () => {
    const t: [boolean, boolean, boolean] = [...tried]
    t[step] = true
    setTried(t)
    if (bad(step)) return
    if (step < 2) go((step + 1) as 1 | 2)
    else void finish()
  }

  const finish = async () => {
    setTried([true, true, true])
    // A field on an earlier step is wrong: back to it.
    if (bad(0)) return go(0)
    if (bad(1)) return go(1)
    if (bad(2) || !n) return
    setBusy(true)
    try {
      const me = await saveProfile(p, n.version)
      toast.success(`Welcome to KDC+, ${me.name?.split(' ')[0] ?? ''}`.trim())
      adoptMe(me)
      router.replace(next)
    } catch (e) {
      const fields = serverErrors(e)
      setServer(fields)
      if (fields.name || fields.dob || fields.gender) go(0)
      else if (fields.email || fields.bloodGroup) go(1)
      toast.error(errorText(e))
      setBusy(false)
    }
  }

  if (!loaded || completed) return <CardSkeleton rows={6} className="mx-auto max-w-2xl" />

  const S = STEPS[step]
  const skip = step === 1 && !p.email.trim() && !p.bloodGroup
  return (
    <div className="mx-auto max-w-2xl py-2">
      {/* Header band, as in the app */}
      <div className="rounded-card bg-brand-800 px-5 pt-5 pb-6 text-white shadow-card sm:px-7">
        <div className="flex items-center justify-between">
          {step > 0 ? (
            <button type="button" onClick={() => go((step - 1) as 0 | 1)} aria-label="Back" className="flex size-[38px] items-center justify-center rounded-full bg-white/10 hover:bg-white/20" disabled={busy}>
              <ChevronLeft className="size-5" />
            </button>
          ) : (
            <span className="h-[38px]" />
          )}
          <span className="rounded-chip bg-white/10 px-2.5 py-1 text-[10.5px] font-bold tracking-[.12em] text-white/85 uppercase">Almost there</span>
        </div>
        <p className="mt-5 text-[11px] font-bold tracking-[.14em] text-brand-200 uppercase">Step {step + 1} of 3</p>
        <h1 className="mt-1 font-display text-[26px] leading-[31px] font-extrabold">Create your profile</h1>
        <p className="mt-1 text-body-sm text-white/70">{S.hint}</p>
        <ol className="mt-5 flex items-start" aria-label="Progress">
          {STEPS.map((s, i) => {
            const done = i < step
            const current = i === step
            return (
              <Fragment key={s.title}>
                <li className="w-[76px]">
                  <button
                    type="button"
                    onClick={() => done && go(i as 0 | 1)}
                    disabled={!done || busy}
                    aria-current={current ? 'step' : undefined}
                    aria-label={`Step ${i + 1}: ${s.title}${done ? ', done' : current ? ', current' : ''}`}
                    className={cn('flex w-full flex-col items-center gap-1.5', done && 'cursor-pointer')}
                  >
                    <span className={cn('flex size-[34px] items-center justify-center rounded-full', done ? 'bg-vital-500' : current ? 'bg-white' : 'border border-white/30 bg-white/5')}>
                      {done ? <Check className="size-4 text-white" strokeWidth={3} /> : <span className={cn('text-[13px] font-bold', current ? 'text-brand-700' : 'text-white/55')}>{i + 1}</span>}
                    </span>
                    <span className={cn('text-[11.5px] font-semibold', current || done ? 'text-white' : 'text-white/50')}>{s.title}</span>
                  </button>
                </li>
                {i < STEPS.length - 1 ? <li aria-hidden className={cn('mt-[16px] h-[2px] flex-1 rounded-full', i < step ? 'bg-vital-500' : 'bg-white/20')} /> : null}
              </Fragment>
            )
          })}
        </ol>
      </div>

      <form
        noValidate
        onSubmit={(ev) => {
          ev.preventDefault()
          forward()
        }}
        className="mt-5 space-y-4"
      >
        <div className="flex items-start gap-3 px-1">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-brand-50">
            <S.Icon className="size-[19px] text-brand-600" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-title-sm font-bold text-ink-900">{S.heading}</h2>
            <p className="mt-0.5 text-body-sm text-ink-500">{S.body}</p>
          </div>
        </div>

        {step === 0 ? (
          <div className="grid gap-4 rounded-card bg-white p-5 shadow-tile sm:grid-cols-2">
            <Field id="wl-name" label="Full name" required error={shown.name} className="sm:col-span-2">
              <Input id="wl-name" className="h-11" value={p.name} onChange={(e) => set({ name: e.target.value })} placeholder="As per government ID" autoComplete="name" maxLength={120} aria-invalid={Boolean(shown.name)} autoFocus />
            </Field>
            <Field id="wl-dob" label="Date of birth" required error={shown.dob}>
              <Input id="wl-dob" type="date" className="h-11" value={p.dob} max={todayIst()} min={minDobIst()} onChange={(e) => set({ dob: e.target.value })} autoComplete="bday" aria-invalid={Boolean(shown.dob)} />
            </Field>
            <Field id="wl-gender" label="Gender" required error={shown.gender}>
              <ChoiceChips label="Gender" options={GENDER_OPTIONS} value={p.gender} onChange={(gender) => set({ gender })} invalid={Boolean(shown.gender)} />
            </Field>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-4 rounded-card bg-white p-5 shadow-tile">
            <Field id="wl-blood" label="Blood group" hint="Optional. Shown to doctors during emergencies." error={shown.bloodGroup}>
              <ChoiceChips label="Blood group" options={BLOOD_OPTIONS} value={p.bloodGroup} onChange={(bloodGroup) => set({ bloodGroup })} allowClear />
            </Field>
            <Field id="wl-email" label="Email address" hint="Optional. For receipts, invoices and lab reports." error={shown.email}>
              <Input id="wl-email" type="email" className="h-11" value={p.email} onChange={(e) => set({ email: e.target.value })} placeholder="you@example.com" autoComplete="email" aria-invalid={Boolean(shown.email)} />
            </Field>
          </div>
        ) : null}

        {step === 2 ? (
          <>
            <div className="rounded-card bg-white p-5 shadow-tile">
              <p className="mb-1 text-[11px] font-bold tracking-[.1em] text-ink-500 uppercase">Your details</p>
              <Summary label="Name" value={p.name.trim()} onEdit={() => go(0)} />
              <Summary label="Date of birth" value={longDate(p.dob)} onEdit={() => go(0)} />
              <Summary label="Gender" value={p.gender ? titleCase(p.gender) : ''} onEdit={() => go(0)} />
              <Summary label="Blood group" value={p.bloodGroup ? displayBlood(p.bloodGroup) : 'Not added'} onEdit={() => go(1)} />
              <Summary label="Email" value={p.email.trim() || 'Not added'} onEdit={() => go(1)} last />
            </div>
            {n ? (
              <section aria-label={n.title} className="space-y-3 rounded-card bg-white p-5 shadow-tile">
                <h3 className="font-display text-body font-bold text-ink-900">{n.title}</h3>
                <p className="text-body-sm whitespace-pre-line text-ink-600">{n.intro}</p>
                <dl className="divide-y divide-ink-50">
                  {n.items.map((i) => (
                    <div key={i.data} className="py-2">
                      <dt className="text-body-sm font-semibold text-ink-900">{i.data}</dt>
                      <dd className="text-body-sm text-ink-600">{i.purpose}</dd>
                    </div>
                  ))}
                </dl>
                <p className="text-body-sm font-semibold text-ink-900">Your rights</p>
                <ul className="list-disc space-y-1 pl-5 text-body-sm text-ink-600">
                  {n.rights.map((r) => <li key={r}>{r}</li>)}
                </ul>
              </section>
            ) : notice.error ? (
              <div role="alert" className="rounded-card bg-white p-5 shadow-tile">
                <p className="text-body-sm text-critical-700">We couldn&rsquo;t load the consent notice, so you can&rsquo;t consent yet. {notice.error}</p>
                <Button variant="secondary" size="sm" className="mt-3" onClick={notice.reload}>Try again</Button>
              </div>
            ) : (
              <CardSkeleton rows={4} />
            )}
            <div className="space-y-3 rounded-card bg-white p-5 shadow-tile">
              {[
                { Icon: Lock, text: 'Your records are private. We share them only with the doctors, labs and pharmacies you use.' },
                { Icon: EyeOff, text: 'KDC+ never sells or shares your health data for advertising.' },
                { Icon: ShieldCheck, text: 'You can download or delete your data at any time.' },
              ].map(({ Icon, text }) => (
                <p key={text} className="flex items-start gap-2.5 text-body-sm text-ink-600">
                  <Icon className="mt-0.5 size-4 shrink-0 text-vital-600" />
                  {text}
                </p>
              ))}
              <div className={cn('mt-1 rounded-tile p-4 ring-1 ring-inset', shown.consent ? 'bg-critical-50/50 ring-critical-200' : 'bg-brand-50/50 ring-brand-100')}>
                <label htmlFor="wl-consent" className="flex cursor-pointer items-start gap-3">
                  <Checkbox id="wl-consent" checked={consent} disabled={!n} onCheckedChange={(c) => setConsentTo(c === true && n ? n.version : null)} className="mt-0.5" aria-describedby={shown.consent ? 'wl-consent-error' : undefined} />
                  <span className="text-body-sm text-ink-700">I consent to KDC+ storing my health information securely for the purpose of providing care, as described in the notice above and the Privacy Policy, and I agree to the Terms of Use.</span>
                </label>
                {/* Outside the label, so opening a policy doesn't tick the box; a new tab keeps this form as it is. */}
                <p className="mt-1.5 pl-8 text-caption text-ink-500">
                  Read the{' '}
                  <a href="/my/legal/privacy-policy" target="_blank" rel="noopener" className="font-semibold text-brand-700 underline-offset-2 hover:underline">Privacy Policy</a>
                  {' '}and the{' '}
                  <a href="/my/legal/terms" target="_blank" rel="noopener" className="font-semibold text-brand-700 underline-offset-2 hover:underline">Terms of Use</a>
                  {' '}(open in a new tab).
                </p>
                {shown.consent ? (
                  <p id="wl-consent-error" role="alert" className="mt-2 pl-8 text-caption text-critical-700">{shown.consent}</p>
                ) : null}
              </div>
            </div>
          </>
        ) : null}

        <div className="flex items-center justify-end gap-3 pt-1">
          {step > 0 ? (
            <Button variant="ghost" size="lg" onClick={() => go((step - 1) as 0 | 1)} disabled={busy} className="mr-auto">
              Back
            </Button>
          ) : null}
          <Button type="submit" size="lg" className="min-w-48 shadow-cta" disabled={busy || (step === 2 && !n)}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            {step < 2 ? (skip ? 'Skip for now' : 'Continue') : busy ? 'Creating your account…' : 'Create my account'}
            {busy ? null : step < 2 ? <ChevronRight /> : <Check />}
          </Button>
        </div>
      </form>
    </div>
  )
}

function Summary({ label, value, onEdit, last }: { label: string; value: string; onEdit: () => void; last?: boolean }) {
  return (
    <div className={cn('flex items-center gap-3 py-2.5', !last && 'border-b border-ink-100')}>
      <span className="w-[110px] shrink-0 text-body-sm text-ink-500">{label}</span>
      <span className="min-w-0 flex-1 truncate text-body-sm font-semibold text-ink-900">{value || '—'}</span>
      <button type="button" onClick={onEdit} className="text-body-sm font-bold text-brand-600 hover:underline" aria-label={`Edit ${label}`}>
        Edit
      </button>
    </div>
  )
}
