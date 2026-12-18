'use client'
import { useEffect, useState } from 'react'
import { CalendarClock, Clock3, Moon, Sun, Sunrise } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiError, errorText } from '@/lib/api/errors'
import { dateTime, fromDateTimeInputs, toDateInput, toTimeInput } from '@/lib/format'
import { nowIso } from '@/lib/clock'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { changeAppointmentDoctor, getDoctorSlots, rescheduleAppointment, type DoctorSlot } from '@/services/appointments.service'
import type { Appointment } from '@/types'

const PERIODS: { key: string; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'morning', label: 'Morning', icon: Sunrise },
  { key: 'afternoon', label: 'Afternoon', icon: Sun },
  { key: 'evening', label: 'Evening', icon: Moon },
]

/** "09:30" → "9:30 AM". */
const clock = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

/** The next seven days from today (IST), for quick date picks. */
function nextDays(): { value: string; day: string; date: string }[] {
  const start = Date.parse(nowIso())
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start + i * 86_400_000)
    const value = toDateInput(d.toISOString())
    const day = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short' }).format(d)
    const date = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' }).format(d)
    return { value, day, date }
  })
}

/**
 * Pick a new day, then one of the doctor's open slots on it (loaded each time the date changes).
 * "Another time" lets an admin place it off the grid; the server still refuses blocked or busy times.
 * With `newDoctor`, the visit goes to that doctor at one of their open slots.
 */
export function RescheduleDialog({ appointment: a, newDoctor, forHospital = false, onClose, onDone }: { appointment: Appointment; newDoctor?: { code: string; name: string }; forHospital?: boolean; onClose: () => void; onDone: () => void }) {
  const today = toDateInput(nowIso())
  const current = toDateInput(a.scheduledAt)
  const [date, setDateValue] = useState(current < today ? today : current)
  // The slots last loaded, and for which date: until they match the chosen date, they are loading.
  const [loaded, setLoaded] = useState<{ date: string; slots: DoctorSlot[]; onLeave: boolean; error: string | null } | null>(null)
  const [time, setTime] = useState('')
  const [custom, setCustom] = useState(false)
  const [customTime, setCustomTime] = useState(toTimeInput(a.scheduledAt))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const days = nextDays()
  const doctorCode = newDoctor?.code ?? a.doctorId

  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today
  const setDate = (d: string) => {
    setDateValue(d)
    setTime('')
    setError(null)
  }

  // Load the doctor's slots when the date changes: one request per date, never in a loop.
  useEffect(() => {
    if (!validDate) return
    let alive = true
    getDoctorSlots(doctorCode, date, a.mode).then(
      (r) => alive && setLoaded({ date, slots: r.slots, onLeave: r.onLeave, error: null }),
      (e) => alive && setLoaded({ date, slots: [], onLeave: false, error: errorText(e) }),
    )
    return () => {
      alive = false
    }
  }, [doctorCode, a.mode, date, validDate])

  const ready = !validDate || loaded?.date === date
  const slots = !validDate ? [] : ready ? loaded!.slots : null
  const onLeave = ready && validDate ? loaded!.onLeave : false
  const loadError = ready && validDate ? loaded!.error : null

  const chosen = custom ? customTime : time
  const sameAsNow = !newDoctor && date === current && chosen === toTimeInput(a.scheduledAt)

  async function submit() {
    if (!date) return setError('Choose a date.')
    if (date < today) return setError('Choose today or a later date.')
    if (!chosen) return setError(custom ? 'Enter a time.' : 'Choose one of the open times.')
    if (sameAsNow) return setError('That is the appointment’s current time. Choose a different one.')
    setBusy(true)
    setError(null)
    try {
      await (newDoctor
        ? act(() => changeAppointmentDoctor(a.id, newDoctor.code, { date, time: chosen }, forHospital), `${newDoctor.name} now has this appointment`)
        : act(() => rescheduleAppointment(a.id, fromDateTimeInputs(date, chosen)), 'Appointment rescheduled'))
      onDone()
      onClose()
    } catch (e) {
      // The toast says it too; keep the reason (busy, blocked, too many requests…) in the dialog.
      setError(e instanceof ApiError ? (Object.values(e.fields)[0]?.[0] ?? e.message) : errorText(e))
      setBusy(false)
    }
  }

  const free = slots?.filter((s) => s.available).length ?? 0
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent title={newDoctor ? `Choose a time with ${newDoctor.name}` : `Reschedule ${a.id}`} description={newDoctor ? `${a.patientName}, instead of ${a.doctorName}` : `${a.patientName} with ${a.doctorName}`} className="max-w-xl">
        <DialogBody>
          <div className="mb-4 flex items-center gap-3 rounded-[14px] bg-ink-50 px-3 py-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-linear-to-br from-brand-500 to-violet-500 text-white"><CalendarClock className="size-4" /></span>
            <div className="min-w-0">
              <p className="text-caption text-ink-400">Currently</p>
              <p className="tnum text-body-sm font-semibold text-ink-900">{dateTime(a.scheduledAt)} · {a.mode === 'clinic' ? 'In clinic' : a.mode === 'audio' ? 'Audio call' : 'Video call'}</p>
            </div>
          </div>

          <Label>New date</Label>
          <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
            {days.map((d) => (
              <button
                key={d.value}
                type="button"
                onClick={() => setDate(d.value)}
                className={cn('min-w-[68px] shrink-0 rounded-[12px] px-2 py-1.5 text-center ring-1 transition-colors', date === d.value ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink-700 ring-ink-100 hover:bg-ink-50')}
              >
                <span className="block text-micro font-semibold uppercase opacity-80">{d.day}</span>
                <span className="tnum block text-body-sm font-semibold">{d.date}</span>
              </button>
            ))}
          </div>
          <Input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} className="tnum mb-4 max-w-[200px]" aria-label="Or pick any date" />

          <div className="mb-2 flex items-center justify-between gap-2">
            <Label className="mb-0">Open times{slots && !loadError && slots.length ? <span className="font-normal text-ink-400"> · {free} free</span> : null}</Label>
            {newDoctor ? null : (
              <button type="button" className="text-caption font-medium text-brand-700 hover:underline" onClick={() => setCustom((c) => !c)}>
                {custom ? 'Pick from open times' : 'Another time'}
              </button>
            )}
          </div>

          {custom ? (
            <div className="mb-2">
              <Input type="time" value={customTime} onChange={(e) => setCustomTime(e.target.value)} className="tnum max-w-[200px]" aria-label="Time" />
              <p className="mt-1 text-caption text-ink-400">Outside the doctor’s slots. The server still refuses a time that is blocked or already booked.</p>
            </div>
          ) : slots === null ? (
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-9 rounded-[10px]" />)}</div>
          ) : loadError ? (
            <p className="rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">Couldn’t load the doctor’s times: {loadError}</p>
          ) : onLeave ? (
            <p className="rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700">The doctor is on leave. Choose another date{newDoctor ? '' : ', or use “Another time”'}.</p>
          ) : !slots.length ? (
            <p className="rounded-chip bg-ink-50 px-3 py-2 text-caption text-ink-500">No open times on this day. Choose another date{newDoctor ? '' : ', or use “Another time”'}.</p>
          ) : (
            <div className="max-h-64 space-y-3 overflow-y-auto pr-1">
              {[...PERIODS, { key: '', label: 'Other', icon: Clock3 }].map((p) => {
                const list = slots.filter((s) => (p.key ? s.period?.toLowerCase() === p.key : !PERIODS.some((x) => x.key === s.period?.toLowerCase())))
                if (!list.length) return null
                const Icon = p.icon
                return (
                  <div key={p.label}>
                    <p className="mb-1.5 flex items-center gap-1.5 text-micro font-semibold tracking-wide text-ink-400 uppercase"><Icon className="size-3.5" />{p.label}</p>
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                      {list.map((s) => (
                        <button
                          key={s.time}
                          type="button"
                          disabled={!s.available}
                          onClick={() => setTime(s.time)}
                          className={cn(
                            'tnum h-9 rounded-[10px] text-body-sm font-medium ring-1 transition-colors',
                            !s.available ? 'cursor-not-allowed bg-ink-50 text-ink-300 line-through ring-ink-50' : time === s.time ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink-800 ring-ink-100 hover:bg-brand-50 hover:ring-brand-200',
                          )}
                        >
                          {clock(s.time)}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {error ? <p role="alert" className="mt-3 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">{error}</p> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy || !chosen}>{busy ? 'Saving…' : chosen ? `Move to ${clock(chosen)}` : 'Reschedule'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
