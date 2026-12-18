'use client'
import { useEffect, useState } from 'react'
import { CalendarClock, Search } from 'lucide-react'
import { PersonCell } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { errorText } from '@/lib/api/errors'
import { dateTime, rupee } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { changeAppointmentDoctor, listReplacementDoctors, type ReplacementDoctor } from '@/services/appointments.service'
import type { Appointment } from '@/types'
import { RescheduleDialog } from './RescheduleDialog'

/** The doctor isn't available: pick another one, then keep the time or choose one of their open slots. */
export function ChangeDoctorDialog({ appointment: a, forHospital = false, onClose, onDone }: { appointment: Appointment; forHospital?: boolean; onClose: () => void; onDone: () => void }) {
  const [q, setQ] = useState('')
  const [loaded, setLoaded] = useState<{ q: string; rows: ReplacementDoctor[]; error: string | null } | null>(null)
  const [chosen, setChosen] = useState<ReplacementDoctor | null>(null)
  const [newTime, setNewTime] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const term = q.trim()

  useEffect(() => {
    let alive = true
    const t = setTimeout(
      () =>
        listReplacementDoctors(a.id, term, forHospital).then(
          (rows) => alive && setLoaded({ q: term, rows, error: null }),
          (e) => alive && setLoaded({ q: term, rows: [], error: errorText(e) }),
        ),
      term ? 300 : 0,
    )
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [a.id, term, forHospital])

  async function keepTime() {
    if (!chosen) return
    setBusy(true)
    setError(null)
    try {
      await act(() => changeAppointmentDoctor(a.id, chosen.code, undefined, forHospital), `${chosen.name} now has this appointment`)
      onDone()
      onClose()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  if (chosen && newTime) return <RescheduleDialog appointment={a} newDoctor={chosen} forHospital={forHospital} onClose={onClose} onDone={onDone} />

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent title={`Change doctor for ${a.id}`} description={`${a.patientName} is booked with ${a.doctorName}, ${dateTime(a.scheduledAt)}`} className="max-w-xl">
        <DialogBody>
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
            <Input value={q} maxLength={80} onChange={(e) => { setQ(e.target.value); setChosen(null) }} placeholder={a.specialty ? `Search ${a.specialty} doctors` : 'Search doctors'} aria-label="Search doctors" className="pl-9" />
          </div>
          {loaded?.q !== term ? (
            <div className="space-y-2">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-16 rounded-[12px]" />)}</div>
          ) : loaded.error ? (
            <p role="alert" className="rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">Couldn’t load doctors: {loaded.error}</p>
          ) : !loaded.rows.length ? (
            <p className="rounded-chip bg-ink-50 px-3 py-2 text-caption text-ink-500">{term ? 'No doctor matches.' : `${forHospital ? 'Your hospital has no other ' : 'No other '}${a.specialty ? `${a.specialty} ` : ''}doctor ${forHospital ? 'who ' : ''}offers ${a.mode === 'clinic' ? 'in-person' : 'video'} consultations.`} {forHospital ? 'Ask KDC+ to reschedule or cancel the appointment.' : 'You can reschedule the appointment, or cancel it with a full refund.'}</p>
          ) : (
            <div role="radiogroup" aria-label="New doctor" className="max-h-80 space-y-2 overflow-y-auto p-0.5">
              {loaded.rows.map((d) => (
                <button
                  key={d.code}
                  type="button"
                  role="radio"
                  aria-checked={chosen?.code === d.code}
                  onClick={() => { setChosen(d); setError(null) }}
                  className={cn('flex w-full items-center justify-between gap-3 rounded-[12px] px-3 py-2.5 text-left ring-1 transition-colors', chosen?.code === d.code ? 'bg-brand-50 ring-brand-600' : 'bg-white ring-ink-100 hover:bg-ink-50')}
                >
                  <PersonCell name={d.name} sub={a.specialty && d.specialty && d.specialty !== a.specialty ? `${a.specialty} · also ${d.specialty}` : (d.specialty ?? undefined)} />
                  <span className="shrink-0 text-right text-caption">
                    <span className={cn('block font-medium', d.freeAtCurrentTime ? 'text-vital-700' : 'text-ink-500')}>{d.freeAtCurrentTime ? 'Free at this time' : d.nextSlot ? `Next: ${dateTime(d.nextSlot)}` : 'No open time in 7 days'}</span>
                    <span className="text-ink-400">Usual fee {rupee(d.fee)}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
          <p className="mt-3 text-caption text-ink-500">
            The patient keeps the price already agreed ({rupee(a.fee)} fee) and is told about the new doctor{a.mode === 'clinic' ? ', who may see them at a different clinic' : ''}. Both doctors are told too.
          </p>
          {error ? <p role="alert" className="mt-3 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">{error}</p> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => setNewTime(true)} disabled={busy || !chosen}><CalendarClock />Choose another time</Button>
          <Button onClick={keepTime} disabled={busy || !chosen?.freeAtCurrentTime}>{busy ? 'Saving…' : 'Change doctor, keep the time'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
