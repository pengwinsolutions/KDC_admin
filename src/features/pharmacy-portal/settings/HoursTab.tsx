'use client'
import { useCallback, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { CalendarClock, Copy, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react'
import { ErrorState, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { confirmAction } from '@/store/overlay.store'
import { getHours, saveHours, type HoursRow, type StoreHours, type StoreStatus, type TimeRange } from '@/services/portal/settings'
import { Callout, fieldErrors } from './shared'

const MAX_RANGES = 4
/** Monday first, the way a shop week reads; weekday numbers stay the server's (0 = Sunday). */
const ORDER = [1, 2, 3, 4, 5, 6, 0]
const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const DEFAULT_RANGE: TimeRange = { opens: '09:00', closes: '21:00' }

interface Day {
  open: boolean
  ranges: TimeRange[]
}
type Week = Day[]

const mins = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}
const allDay = (r: TimeRange) => r.opens === '00:00' && r.closes === '24:00'

const weekOf = (h: StoreHours): Week => {
  const w: Week = NAMES.map(() => ({ open: false, ranges: [] }))
  for (const d of h.days) w[d.weekday] = { open: !d.closed && d.ranges.length > 0, ranges: d.ranges.map((r) => ({ ...r })) }
  return w
}

/** Problems per weekday: backwards, overlapping or empty ranges. */
function problems(w: Week): Record<number, string> {
  const out: Record<number, string> = {}
  w.forEach((d, i) => {
    if (!d.open) return
    if (!d.ranges.length) return void (out[i] = 'Add opening hours or mark the day closed.')
    const sorted = [...d.ranges].sort((a, b) => mins(a.opens) - mins(b.opens))
    for (const r of sorted) {
      if (!r.opens || !r.closes) return void (out[i] = 'Enter both times.')
      if (mins(r.closes) <= mins(r.opens)) return void (out[i] = `${r.opens}–${r.closes} ends before it starts. For past midnight, close at 24:00 and open the next day at 00:00.`)
    }
    for (let k = 1; k < sorted.length; k++) if (mins(sorted[k].opens) < mins(sorted[k - 1].closes)) return void (out[i] = 'Two ranges overlap.')
  })
  return out
}

const rowsOf = (w: Week): HoursRow[] => w.flatMap((d, weekday): HoursRow[] => (d.open ? [...d.ranges].sort((a, b) => mins(a.opens) - mins(b.opens)).map((r) => ({ weekday, opens: r.opens, closes: r.closes })) : [{ weekday, closed: true as const }]))

/** "9:00 AM" from "09:00" ("24:00" → midnight). */
export const clock12 = (t: string) => {
  if (t === '24:00') return 'midnight'
  const [h, m] = t.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

export function HoursTab({ canEdit, onStatus }: { canEdit: boolean; onStatus: (s: StoreStatus) => void }) {
  const res = useResource(getHours)
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!res.data) return <Skeleton className="h-96 w-full" />
  return <HoursEditor key={JSON.stringify(res.data.days)} hours={res.data} canEdit={canEdit} onSaved={(h) => (onStatus(h.storeStatus), res.reload())} />
}

function HoursEditor({ hours, canEdit, onSaved }: { hours: StoreHours; canEdit: boolean; onSaved: (h: StoreHours) => void }) {
  const initial = useMemo(() => weekOf(hours), [hours])
  const [week, setWeek] = useState<Week>(() => (hours.configured ? initial : NAMES.map((_, i) => ({ open: i !== 0, ranges: [{ ...DEFAULT_RANGE }] }))))
  const [editing, setEditing] = useState(hours.configured)
  const [busy, setBusy] = useState(false)
  const [serverErrors, setServerErrors] = useState<Record<number, string>>({})
  const errs = { ...problems(week), ...serverErrors }
  const dirty = !hours.configured ? editing : JSON.stringify(week) !== JSON.stringify(initial)

  const update = useCallback((i: number, fn: (d: Day) => Day) => {
    setWeek((w) => w.map((d, k) => (k === i ? fn(d) : d)))
    setServerErrors((e) => {
      const { [i]: _drop, ...rest } = e
      void _drop
      return rest
    })
  }, [])

  const copyToAll = (i: number) => {
    setWeek((w) => w.map(() => ({ open: w[i].open, ranges: w[i].ranges.map((r) => ({ ...r })) })))
    setServerErrors({})
    toast.success(`${NAMES[i]}’s hours copied to every day`)
  }

  const save = async () => {
    if (Object.keys(problems(week)).length) return toast.error('Fix the highlighted days first.')
    if (week.every((d) => !d.open)) return toast.error('Open at least one day, or clear the hours to stay always open.')
    const rows = rowsOf(week)
    setBusy(true)
    try {
      const h = await saveHours(rows)
      toast.success('Opening hours saved')
      onSaved(h)
    } catch (e) {
      // Errors are keyed hours.<i>.<field>: back to the row's weekday.
      const f = fieldErrors(e)
      const byDay: Record<number, string> = {}
      for (const [k, msg] of Object.entries(f)) {
        const i = Number(/^hours\.(\d+)/.exec(k)?.[1])
        if (Number.isInteger(i) && rows[i]) byDay[rows[i].weekday] = msg
      }
      setServerErrors(byDay)
      toast.error(Object.keys(byDay).length ? 'Some days need fixing.' : errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const clear = () =>
    confirmAction({
      title: 'Clear opening hours?',
      description: 'With no hours set, the store counts as always open (KDC+ can assign orders at any time unless you pause).',
      confirmLabel: 'Clear hours',
      destructive: true,
      onConfirm: async () => onSaved(await act(() => saveHours([]), 'Opening hours cleared: always open')),
    })

  if (!editing) {
    return (
      <Panel>
        <div className="flex flex-col items-center px-6 py-10 text-center">
          <div className="mb-3 grid size-12 place-items-center rounded-tile bg-brand-50 text-brand-600">
            <CalendarClock className="size-6" />
          </div>
          <p className="font-display text-title-sm text-ink-900">No hours set: always open</p>
          <p className="mt-1 max-w-md text-body-sm text-ink-500">KDC+ can assign you orders at any time of day. Set your opening hours so orders arrive only when someone’s there to accept and pack them.</p>
          {canEdit ? (
            <Button className="mt-4" onClick={() => setEditing(true)}>
              <Plus />
              Set opening hours
            </Button>
          ) : null}
        </div>
      </Panel>
    )
  }

  return (
    <Panel
      title="Weekly opening hours"
      description={`Times are in India time (${hours.timezone}). Several ranges a day are fine, e.g. a lunch break. A closed day gets no new orders.`}
      actions={hours.configured && canEdit ? <Button variant="ghost" size="sm" onClick={clear}><Trash2 />Clear hours</Button> : undefined}
      flush
    >
      {!hours.configured ? <Callout className="mx-5 mt-2 mb-1" tone="info">Not saved yet: these are suggested hours (9 AM – 9 PM, Sunday closed). Adjust and save.</Callout> : null}
      <ul className="divide-y divide-ink-50">
        {ORDER.map((i) => {
          const d = week[i]
          const err = errs[i]
          return (
            <li key={i} className={cn('grid gap-3 px-5 py-3 sm:grid-cols-[150px_1fr_auto] sm:items-start', err && 'bg-critical-50/40')}>
              <div className="flex items-center gap-3 pt-1">
                <Switch checked={d.open} onCheckedChange={(open) => update(i, (x) => ({ open, ranges: open && !x.ranges.length ? [{ ...DEFAULT_RANGE }] : x.ranges }))} disabled={!canEdit} aria-label={`${NAMES[i]} open`} />
                <span className="text-body-sm font-semibold text-ink-800">{NAMES[i]}</span>
              </div>
              <div className="min-w-0">
                {!d.open ? (
                  <p className="pt-1.5 text-body-sm text-ink-400">Closed</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {d.ranges.map((r, k) =>
                      allDay(r) ? (
                        <div key={k} className="flex items-center gap-2">
                          <span className="inline-flex h-9 items-center rounded-chip bg-vital-50 px-3 text-body-sm font-medium text-vital-700">Open 24 hours</span>
                          {canEdit ? <Button variant="ghost" size="sm" onClick={() => update(i, () => ({ open: true, ranges: [{ ...DEFAULT_RANGE }] }))}>Set times</Button> : null}
                        </div>
                      ) : (
                        <div key={k} className="flex flex-wrap items-center gap-2">
                          <Input type="time" value={r.opens} disabled={!canEdit} onChange={(e) => update(i, (x) => ({ ...x, ranges: x.ranges.map((y, j) => (j === k ? { ...y, opens: e.target.value } : y)) }))} className="tnum w-32" aria-label={`${NAMES[i]} range ${k + 1} opens`} aria-invalid={Boolean(err)} />
                          <span className="text-caption text-ink-400">to</span>
                          {r.closes === '24:00' ? (
                            <span className="inline-flex h-9 w-32 items-center rounded-chip bg-ink-50 px-3 text-body-sm text-ink-600">Midnight</span>
                          ) : (
                            <Input type="time" value={r.closes} disabled={!canEdit} onChange={(e) => update(i, (x) => ({ ...x, ranges: x.ranges.map((y, j) => (j === k ? { ...y, closes: e.target.value } : y)) }))} className="tnum w-32" aria-label={`${NAMES[i]} range ${k + 1} closes`} aria-invalid={Boolean(err)} />
                          )}
                          {canEdit ? (
                            <label className="inline-flex items-center gap-1.5 text-caption text-ink-500">
                              <input type="checkbox" className="accent-brand-600" checked={r.closes === '24:00'} onChange={(e) => update(i, (x) => ({ ...x, ranges: x.ranges.map((y, j) => (j === k ? { ...y, closes: e.target.checked ? '24:00' : '23:00' } : y)) }))} />
                              Until midnight
                            </label>
                          ) : null}
                          {canEdit && d.ranges.length > 1 ? (
                            <Button variant="ghost" size="icon-sm" aria-label={`Remove ${NAMES[i]} range ${k + 1}`} onClick={() => update(i, (x) => ({ ...x, ranges: x.ranges.filter((_, j) => j !== k) }))}>
                              <X />
                            </Button>
                          ) : null}
                        </div>
                      ),
                    )}
                    {err ? <p className="text-caption text-critical-700" role="alert">{err}</p> : null}
                  </div>
                )}
              </div>
              {canEdit ? (
                <div className="flex flex-wrap items-center gap-1 sm:justify-end">
                  {d.open && d.ranges.length < MAX_RANGES && !d.ranges.some(allDay) ? (
                    <Button variant="ghost" size="sm" onClick={() => update(i, (x) => ({ ...x, ranges: [...x.ranges, { opens: x.ranges.at(-1)?.closes && x.ranges.at(-1)!.closes < '23:00' ? x.ranges.at(-1)!.closes : '17:00', closes: '21:00' }] }))}>
                      <Plus />
                      Add hours
                    </Button>
                  ) : null}
                  {d.open && !d.ranges.some(allDay) ? (
                    <Button variant="ghost" size="sm" onClick={() => update(i, () => ({ open: true, ranges: [{ opens: '00:00', closes: '24:00' }] }))}>24 h</Button>
                  ) : null}
                  <Button variant="ghost" size="sm" onClick={() => copyToAll(i)} title={`Use ${NAMES[i]}’s hours for every day`}>
                    <Copy />
                    Copy to all
                  </Button>
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
      {canEdit ? (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-ink-50 px-5 py-3">
          {dirty ? <span className="mr-auto text-caption text-caution-700">Unsaved changes</span> : null}
          {dirty ? (
            <Button variant="secondary" onClick={() => (hours.configured ? (setWeek(initial), setServerErrors({})) : setEditing(false))}>
              <RotateCcw />
              {hours.configured ? 'Discard' : 'Cancel'}
            </Button>
          ) : null}
          <Button onClick={() => void save()} disabled={busy || !dirty}>
            <Save />
            {busy ? 'Saving…' : 'Save hours'}
          </Button>
        </div>
      ) : null}
    </Panel>
  )
}
