'use client'

import { useState } from 'react'
import { Loader2, Plus, Save, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { ApiError, errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { saveDoctorSchedule } from '@/services/doctors.service'
import type { ConsultMode, DoctorScheduleInput, DoctorScheduleSummary } from '@/types'
import { MODE_LABEL } from './shared'

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** Monday first, as clinics plan their week. */
const ORDER = [1, 2, 3, 4, 5, 6, 0]
const SLOTS = [10, 15, 20, 30]
const MODES: ConsultMode[] = ['video', 'audio', 'clinic']
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))

type Day = { on: boolean; sessions: { from: string; to: string }[]; modes: ConsultMode[] }

/** Problems the server would also refuse, shown next to the day (the server checks again). */
function problemsOf(days: Day[], slot: number, breakFrom: string, breakTo: string): Record<string, string> {
  const e: Record<string, string> = {}
  if (Boolean(breakFrom) !== Boolean(breakTo)) e.break = 'Set both ends of the break, or neither.'
  else if (breakFrom && mins(breakTo) <= mins(breakFrom)) e.break = 'The break must end after it starts.'
  days.forEach((d, w) => {
    if (!d.on) return
    if (!d.sessions.length) e[w] = 'Add a session, or switch the day off.'
    else if (!d.modes.length) e[w] = 'Choose at least one consultation type.'
    const sorted = [...d.sessions].sort((a, b) => mins(a.from) - mins(b.from))
    sorted.forEach((s, k) => {
      if (!s.from || !s.to || mins(s.to) <= mins(s.from)) e[w] = 'Each session must end after it starts.'
      else if (mins(s.to) - mins(s.from) < slot) e[w] = `A session must fit at least one ${slot}-minute slot.`
      else if (k > 0 && mins(s.from) < mins(sorted[k - 1].to)) e[w] = 'Sessions can’t overlap.'
    })
  })
  return e
}

/**
 * Operations edit a doctor's weekly consultation timings (what patients can book). Same rules as the
 * doctor app; already booked appointments stay. Offered: the consultation types the doctor has on.
 */
export function ScheduleEditor({ doctorId, name, schedule, offered, onSaved, onCancel }: { doctorId: string; name: string; schedule: DoctorScheduleSummary; offered: Record<ConsultMode, boolean>; onSaved: () => void; onCancel: () => void }) {
  const modes = MODES.filter((m) => offered[m])
  const [slot, setSlot] = useState(schedule.slotMinutes)
  const [breakFrom, setBreakFrom] = useState(schedule.breakFrom ?? '')
  const [breakTo, setBreakTo] = useState(schedule.breakTo ?? '')
  const [days, setDays] = useState<Day[]>(() =>
    Array.from({ length: 7 }, (_, w) => {
      const d = schedule.days.find((x) => x.weekday === w)
      return { on: Boolean(d?.on), sessions: d?.sessions.length ? d.sessions : [], modes: (d?.modes.length ? d.modes : modes).filter((m) => offered[m]) }
    }),
  )
  const [busy, setBusy] = useState(false)
  const [server, setServer] = useState<string | null>(null)
  const problems = problemsOf(days, slot, breakFrom, breakTo)

  const change = (w: number, fn: (d: Day) => Day) => {
    setServer(null)
    setDays((all) => all.map((d, i) => (i === w ? fn(d) : d)))
  }
  const copyToWeekdays = (w: number) => {
    setServer(null)
    setDays((all) => all.map((d, i) => (i >= 1 && i <= 5 && i !== w ? { ...all[w], sessions: all[w].sessions.map((s) => ({ ...s })), modes: [...all[w].modes] } : d)))
  }

  const save = async () => {
    if (busy || Object.keys(problems).length) return
    const input: DoctorScheduleInput = {
      slotMinutes: slot,
      breakFrom: breakFrom || null,
      breakTo: breakTo || null,
      days: days.flatMap((d, weekday) => (d.on ? [{ weekday, sessions: d.sessions, modes: d.modes }] : [])),
    }
    setBusy(true)
    try {
      await saveDoctorSchedule(doctorId, input)
      toast.success(`${name}’s consultation timings saved`)
      onSaved()
    } catch (e) {
      setServer(e instanceof ApiError && Object.keys(e.fields).length ? Object.values(e.fields).flat().join(' ') : errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <DialogContent title={`Consultation timings · ${name}`} description="What patients can book each week. Appointments already booked stay as they are. Saved changes are recorded in the doctor’s activity." className="max-w-3xl">
      <DialogBody className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="sched-slot">Slot length</Label>
            <Select id="sched-slot" value={String(slot)} onValueChange={(v) => setSlot(Number(v))} options={SLOTS.map((m) => ({ value: String(m), label: `${m} minutes` }))} ariaLabel="Slot length" disabled={busy} />
          </div>
          <div>
            <Label htmlFor="sched-break-from">Daily break from</Label>
            <Input id="sched-break-from" type="time" value={breakFrom} onChange={(e) => setBreakFrom(e.target.value)} disabled={busy} className="tnum" />
          </div>
          <div>
            <Label htmlFor="sched-break-to">to</Label>
            <Input id="sched-break-to" type="time" value={breakTo} onChange={(e) => setBreakTo(e.target.value)} disabled={busy} className="tnum" />
          </div>
        </div>
        {problems.break ? <p className="text-caption text-critical-700">{problems.break}</p> : null}
        {!modes.length ? <p className="rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700">This doctor offers no consultation type yet: turn one on in Edit profile first.</p> : null}

        <ul className="divide-y divide-ink-50 rounded-tile ring-1 ring-inset ring-ink-100">
          {ORDER.map((w) => {
            const d = days[w]
            return (
              <li key={w} className={cn('px-3 py-2.5', !d.on && 'bg-ink-50/40')}>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex w-32 items-center gap-2 text-body-sm font-medium text-ink-800">
                    <Checkbox checked={d.on} disabled={busy || !modes.length} onCheckedChange={(c) => change(w, (x) => ({ ...x, on: c === true, sessions: c === true && !x.sessions.length ? [{ from: '09:00', to: '13:00' }] : x.sessions }))} aria-label={`${WEEKDAYS[w]} working`} />
                    {WEEKDAYS[w]}
                  </label>
                  {d.on ? (
                    <div className="flex flex-wrap items-center gap-3">
                      {modes.map((m) => (
                        <label key={m} className="flex items-center gap-1.5 text-caption text-ink-600">
                          <Checkbox checked={d.modes.includes(m)} disabled={busy} onCheckedChange={(c) => change(w, (x) => ({ ...x, modes: c === true ? [...x.modes, m] : x.modes.filter((y) => y !== m) }))} aria-label={`${WEEKDAYS[w]} ${MODE_LABEL[m]}`} />
                          {MODE_LABEL[m]}
                        </label>
                      ))}
                      {w >= 1 && w <= 5 ? (
                        <button type="button" className="text-caption font-medium text-brand-700 hover:underline" onClick={() => copyToWeekdays(w)} disabled={busy}>
                          Copy to Mon–Fri
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <span className="text-body-sm text-ink-400">Not working</span>
                  )}
                </div>
                {d.on ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 pl-0 sm:pl-[8.75rem]">
                    {d.sessions.map((s, i) => (
                      <span key={i} className="inline-flex items-center gap-1 rounded-chip bg-white px-1.5 py-1 ring-1 ring-inset ring-ink-100">
                        <Input type="time" value={s.from} onChange={(e) => change(w, (x) => ({ ...x, sessions: x.sessions.map((y, j) => (j === i ? { ...y, from: e.target.value } : y)) }))} disabled={busy} className="h-8 w-[7.5rem] tnum" aria-label={`${WEEKDAYS[w]} session ${i + 1} from`} />
                        <span className="text-ink-400">–</span>
                        <Input type="time" value={s.to} onChange={(e) => change(w, (x) => ({ ...x, sessions: x.sessions.map((y, j) => (j === i ? { ...y, to: e.target.value } : y)) }))} disabled={busy} className="h-8 w-[7.5rem] tnum" aria-label={`${WEEKDAYS[w]} session ${i + 1} to`} />
                        <button type="button" onClick={() => change(w, (x) => ({ ...x, sessions: x.sessions.filter((_, j) => j !== i) }))} disabled={busy} aria-label={`Remove ${WEEKDAYS[w]} session ${i + 1}`} className="rounded p-1 text-ink-400 hover:bg-critical-50 hover:text-critical-700">
                          <Trash2 className="size-4" />
                        </button>
                      </span>
                    ))}
                    {d.sessions.length < 6 ? (
                      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => change(w, (x) => ({ ...x, sessions: [...x.sessions, x.sessions.length ? { from: x.sessions[x.sessions.length - 1].to, to: '20:00' } : { from: '09:00', to: '13:00' }] }))}>
                        <Plus />
                        Session
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                {problems[w] ? <p className="mt-1 text-caption text-critical-700 sm:pl-[8.75rem]">{problems[w]}</p> : null}
              </li>
            )
          })}
        </ul>
        {server ? <p role="alert" className="rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">{server}</p> : null}
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>
        <Button type="button" onClick={() => void save()} disabled={busy || Object.keys(problems).length > 0}>
          {busy ? <Loader2 className="animate-spin" /> : <Save />}
          Save timings
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}
