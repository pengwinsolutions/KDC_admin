'use client'
/** After the consultation (the app's "Consultation completed"): duration, the prescription, and anonymous feedback. */
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { CalendarX2, Check, FileText, Pill, Star } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/input'
import { ErrorState } from '@/components/data/primitives'
import { errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { getPrescription } from '@/services/portal/patient'
import { Avatar, Badge, CardSkeleton, EmptyState, Section } from '../ui/premium'
import { FEEDBACK_TAGS, getConsultAppointment, getSession, photoSrc, sendFeedback } from '@/services/portal/patient-consult'
import { plural, useLoad } from './shared'
import { NotFound, isUpcoming, minutesUntil } from './appointment-ui'
import { useVisibleInterval } from '../pharmacy/parts'

const duration = (s: number) => `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} sec`
const LABELS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent']

export function ConsultCompleteScreen({ code }: { code: string }) {
  const router = useRouter()
  const appt = useLoad(() => getConsultAppointment(code), code)
  const a = appt.data ?? appt.stale
  // Until the doctor completes it and the prescription is here.
  useVisibleInterval(appt.reload, 30_000, Boolean(a && (isUpcoming(a) || a.awaitingNotes || (a.status === 'completed' && !a.prescriptionCode))))
  // The session only exists once the consultation was entered; don't ask for others.
  const started = a ? a.status === 'completed' || a.status === 'waiting' || a.status === 'in_progress' : false
  const session = useLoad(() => (started ? getSession(code).catch(() => null) : Promise.resolve(null)), `s${code}-${started}-${a?.status}`)
  const rx = useLoad(() => (a?.prescriptionCode ? getPrescription(a.prescriptionCode).catch(() => null) : Promise.resolve(null)), `rx${a?.prescriptionCode ?? ''}`)
  const [rating, setRating] = useState(5)
  const [tags, setTags] = useState<string[]>(FEEDBACK_TAGS.slice(0, 2))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  if (appt.status === 404) return <NotFound what="Appointment" back={{ href: '/my/appointments', label: 'All appointments' }} />
  if (appt.error && !a) return <div className="rounded-card bg-white shadow-tile"><ErrorState message={appt.error} onRetry={appt.reload} /></div>
  if (!a) return <div className="mx-auto max-w-xl"><CardSkeleton rows={6} /></div>

  const detail = `/my/appointments/${encodeURIComponent(a.code)}`
  // Only a consultation that took place (or is under way) has an "after" page.
  const notHeld =
    a.status === 'cancelled'
      ? { title: 'This appointment was cancelled', body: 'It didn’t take place, so there’s nothing to rate.' }
      : a.status === 'no_show'
        ? { title: 'This consultation was missed', body: 'It didn’t take place, so there’s nothing to rate.' }
        : a.status === 'pending_payment' || (isUpcoming(a) && !started && minutesUntil(a) > 0)
          ? { title: 'This consultation hasn’t happened yet', body: 'You can rate it and see the prescription here after it ends.' }
          : null
  if (notHeld) {
    return (
      <div className="mx-auto max-w-xl rounded-card bg-white shadow-tile">
        <EmptyState icon={<CalendarX2 />} title={notHeld.title} body={notHeld.body} action={<Button asChild><Link href={detail}>Back to appointment</Link></Button>} />
      </div>
    )
  }
  const done = a.status === 'completed'
  const canRate = a.canGiveFeedback
  const secs = session.data?.elapsedSeconds ?? null
  const submit = async () => {
    setBusy(true)
    try {
      await sendFeedback(a.code, { rating, tags, note })
      toast.success('Thanks for your feedback', { description: 'It stays anonymous to the doctor.' })
      router.push(detail)
    } catch (e) {
      toast.error(errorText(e) || 'We could not send your feedback. Please try again.')
      setBusy(false)
    }
  }
  const onStarKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') setRating((r) => Math.min(5, r + 1))
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') setRating((r) => Math.max(1, r - 1))
    else return
    e.preventDefault()
  }

  return (
    <div className="mx-auto max-w-xl space-y-5 py-2">
      <div className="flex flex-col items-center text-center">
        <span className="grid size-16 place-items-center rounded-[22px] bg-vital-50 text-vital-600"><Check className="size-8" strokeWidth={3} aria-hidden /></span>
        <h1 className="mt-5 font-display text-[26px] font-extrabold tracking-tight text-ink-900">{done ? 'Consultation completed' : 'You’ve left the consultation'}</h1>
        {secs !== null ? <p className="mt-1 text-body text-ink-500">Duration {duration(secs)}</p> : null}
        {!done ? <p className="mt-1 text-body-sm text-ink-500">The doctor completes the consultation; it updates here when they do.</p> : null}
      </div>

      <Section>
        <div className="flex items-center gap-3.5">
          <Avatar name={a.doctor?.name ?? 'Doctor'} src={photoSrc(a.doctor?.photoUrl)} size={48} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display font-bold text-ink-900">{a.doctor?.name}</p>
            <p className="truncate text-body-sm text-ink-500">{a.doctor?.specialty}</p>
          </div>
          {done ? <Badge tone="vital" dot>Completed</Badge> : null}
        </div>
        <div className="mt-4 border-t border-ink-50 pt-4">
          {rx.data ? (
            <div className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600"><FileText className="size-4" aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink-900">Prescription issued</p>
                <p className="truncate text-caption text-ink-400">{plural(rx.data.items.length, 'medicine')}{rx.data.followUp?.required && rx.data.followUp.date ? ' · follow-up advised' : ''}</p>
              </div>
            </div>
          ) : (
            <p className="text-body-sm text-ink-500">Your prescription appears here as soon as the doctor issues it.</p>
          )}
        </div>
      </Section>

      {canRate ? (
        <Section>
          <div className="text-center">
            <h2 className="font-display text-title-md font-extrabold text-ink-900">How was your consultation?</h2>
            <p className="mt-1 text-body-sm text-ink-500">Your feedback stays anonymous to the doctor.</p>
            <div role="radiogroup" aria-label="Rating" tabIndex={0} onKeyDown={onStarKey} className="mt-5 inline-flex gap-1.5 rounded-full p-1 focus-visible:outline-2 focus-visible:outline-brand-600">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} tabIndex={-1} onClick={() => setRating(n)} className="transition-transform hover:scale-110">
                  <Star className={cn('size-9', n <= rating ? 'fill-caution-500 text-caution-500' : 'text-ink-200')} aria-hidden />
                </button>
              ))}
            </div>
            <p className="mt-1 text-body-sm font-semibold text-ink-700">{LABELS[rating]}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {FEEDBACK_TAGS.map((t) => {
                const on = tags.includes(t)
                return (
                  <button key={t} type="button" aria-pressed={on} onClick={() => setTags((c) => (on ? c.filter((x) => x !== t) : [...c, t]))} className={cn('h-9 rounded-full px-3.5 text-body-sm font-semibold', on ? 'bg-brand-600 text-white' : 'bg-white text-ink-600 ring-1 ring-inset ring-ink-200 hover:bg-brand-50/60')}>
                    {t}
                  </button>
                )
              })}
            </div>
            <Textarea className="mt-4" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note about your experience (optional)" aria-label="Note" />
          </div>
        </Section>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row">
        {a.prescriptionCode ? (
          <Button asChild size="lg" className="flex-1 shadow-cta"><Link href={`/my/prescriptions/${encodeURIComponent(a.prescriptionCode)}`}><Pill />View Prescription</Link></Button>
        ) : null}
        {canRate ? (
          <Button size="lg" variant={a.prescriptionCode ? 'secondary' : 'primary'} className={cn('flex-1', !a.prescriptionCode && 'shadow-cta')} disabled={busy} onClick={submit} aria-busy={busy}>{busy ? 'Sending…' : 'Submit Feedback'}</Button>
        ) : (
          <Button asChild size="lg" variant="secondary" className="flex-1"><Link href={detail}>Back to appointment</Link></Button>
        )}
      </div>
    </div>
  )
}
