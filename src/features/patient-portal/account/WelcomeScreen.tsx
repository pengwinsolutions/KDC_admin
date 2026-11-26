'use client'
/**
 * Profile setup after the first sign-in (the app's "Complete your profile"): who you are,
 * then health basics and consent. Nothing else opens until it's saved (ProfileGate).
 */
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Check, HeartPulse, Loader2, ShieldCheck, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { errorText } from '@/lib/api/errors'
import { safeNext } from '@/lib/portal'
import { getMe } from '@/services/portal/patient'
import { HEIGHT_CM, WEIGHT_KG, measureError, parseMeasure, saveMedical, saveProfile, type ProfileInput } from '@/services/portal/patient-account'
import { useSessionStore } from '@/store/session.store'
import { CardSkeleton, Section, Stepper } from '../ui/premium'
import { ChoiceChips, Field } from '../common'
import { BLOOD_OPTIONS, ProfileFields, profileErrors, serverErrors } from './forms'
import { adoptMe } from './session'

const STEPS = ['About you', 'Health basics']

export function WelcomeScreen() {
  const router = useRouter()
  const params = useSearchParams()
  const next = safeNext(params.get('next'), 'patient') ?? '/my'
  const completed = useSessionStore((s) => s.session?.profileCompleted !== false)
  const [loaded, setLoaded] = useState(false)
  const [step, setStep] = useState(0)
  const [p, setP] = useState<ProfileInput>({ name: '', dob: '', gender: '', email: '', bloodGroup: '' })
  const [height, setHeight] = useState('')
  const [weight, setWeight] = useState('')
  const [consent, setConsent] = useState(false)
  const [tried, setTried] = useState<[boolean, boolean]>([false, false])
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

  const e1 = profileErrors(p)
  const e2 = { height: measureError(height, HEIGHT_CM, 'cm'), weight: measureError(weight, WEIGHT_KG, 'kg'), consent: consent ? null : 'Your consent is needed to store health information' }
  const shown = { ...(tried[0] ? e1 : {}), ...(tried[1] ? e2 : {}), ...server }

  const toStep2 = () => {
    setTried([true, tried[1]])
    if (Object.values(e1).some(Boolean)) return
    setStep(1)
  }

  const finish = async () => {
    setTried([true, true])
    if (Object.values(e1).some(Boolean)) return setStep(0)
    if (Object.values(e2).some(Boolean)) return
    setBusy(true)
    try {
      const me = await saveProfile(p, true)
      const h = parseMeasure(height)
      const w = parseMeasure(weight)
      if (me.selfMemberId && (h !== null || w !== null)) {
        await saveMedical(me.selfMemberId, { ...(h !== null ? { heightCm: h } : {}), ...(w !== null ? { weightKg: w } : {}) }).catch(() => toast.info('Profile saved. Add your height and weight later in Medical information.'))
      }
      toast.success(`Welcome to KDC+, ${me.name?.split(' ')[0] ?? ''}`.trim())
      adoptMe(me)
      router.replace(next)
    } catch (e) {
      const fields = serverErrors(e)
      setServer(fields)
      if (fields.name || fields.dob || fields.gender || fields.email) setStep(0)
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  if (!loaded || completed) return <CardSkeleton rows={6} className="mx-auto max-w-2xl" />

  return (
    <div className="mx-auto max-w-2xl space-y-5 py-2">
      <header className="text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          {step === 0 ? <UserRound className="size-7" /> : <HeartPulse className="size-7" />}
        </span>
        <h1 className="mt-4 font-display text-[28px] leading-tight font-extrabold tracking-tight text-ink-900">Complete your profile</h1>
        <p className="mt-1.5 text-body text-ink-500">This helps doctors give you safer, more accurate advice.</p>
      </header>
      <Stepper steps={STEPS} current={step} />
      <Section>
        <form
          noValidate
          onSubmit={(ev) => {
            ev.preventDefault()
            if (step === 0) toStep2()
            else void finish()
          }}
          className="space-y-5"
        >
          {step === 0 ? (
            <ProfileFields value={p} onChange={(v) => { setP(v); setServer({}) }} errors={shown} />
          ) : (
            <>
              <Field id="wl-blood" label="Blood group" hint="Shown to doctors during emergencies.">
                <ChoiceChips label="Blood group" options={BLOOD_OPTIONS} value={p.bloodGroup} onChange={(bloodGroup) => setP({ ...p, bloodGroup })} allowClear />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="wl-h" label="Height (cm)" error={shown.height} hint="Optional">
                  <Input id="wl-h" inputMode="decimal" className="tnum h-11" value={height} onChange={(e) => setHeight(e.target.value)} placeholder="165" aria-invalid={Boolean(shown.height)} />
                </Field>
                <Field id="wl-w" label="Weight (kg)" error={shown.weight} hint="Optional">
                  <Input id="wl-w" inputMode="decimal" className="tnum h-11" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="62" aria-invalid={Boolean(shown.weight)} />
                </Field>
              </div>
              <div className={`rounded-tile p-4 ring-1 ring-inset ${shown.consent ? 'bg-critical-50/50 ring-critical-200' : 'bg-brand-50/50 ring-brand-100'}`}>
                <label htmlFor="wl-consent" className="flex cursor-pointer items-start gap-3">
                  <Checkbox id="wl-consent" checked={consent} onCheckedChange={(c) => setConsent(c === true)} className="mt-0.5" aria-describedby={shown.consent ? 'wl-consent-error' : undefined} />
                  <span className="text-body-sm text-ink-700">I consent to KDC+ storing my health information securely for the purpose of providing care, as described in the Privacy Policy, and I agree to the Terms of Use.</span>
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
                  <p id="wl-consent-error" role="alert" className="mt-2 pl-8 text-caption text-critical-700">
                    {shown.consent}
                  </p>
                ) : (
                  <p className="mt-2 flex items-center gap-1.5 pl-8 text-caption text-ink-500">
                    <ShieldCheck className="size-3.5 text-brand-600" /> Shared only with doctors you consult, and checked by the pharmacy.
                  </p>
                )}
              </div>
            </>
          )}
          <div className="flex items-center justify-between gap-3 border-t border-ink-50 pt-5">
            {step === 1 ? (
              <Button variant="ghost" onClick={() => setStep(0)} disabled={busy}>
                Back
              </Button>
            ) : (
              <span className="text-caption text-ink-400">Step 1 of 2</span>
            )}
            <Button type="submit" size="lg" className="shadow-cta" disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : step === 1 ? <Check /> : null}
              {step === 0 ? 'Continue' : 'Complete Profile'}
            </Button>
          </div>
        </form>
      </Section>
    </div>
  )
}
