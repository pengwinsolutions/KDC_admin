'use client'
import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import { CalendarOff, CalendarPlus, Trash2 } from 'lucide-react'
import { EmptyState, ErrorState, Panel, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { getHolidays, saveHolidays, type Holiday } from '@/services/portal/settings'
import { addDays, FieldError, fieldErrors, todayIso } from './shared'

const MAX = 100
const long = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const dayText = (d: string) => long.format(new Date(`${d}T00:00:00Z`))
const daysAway = (d: string) => Math.round((new Date(`${d}T00:00:00Z`).getTime() - new Date(`${todayIso()}T00:00:00Z`).getTime()) / 86_400_000)

/** Whole days closed (festivals, stock taking). Saving replaces the upcoming list; past ones stay as they were. */
export function HolidaysTab({ canEdit, onChanged }: { canEdit: boolean; onChanged: () => void }) {
  const [showPast, setShowPast] = useState(false)
  const fetch = useCallback(() => getHolidays(showPast), [showPast])
  const res = useResource(fetch, String(showPast))
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const list = res.data ?? []
  const upcoming = list.filter((h) => !h.past)
  const past = list.filter((h) => h.past)

  const put = async (next: { date: string; reason?: string }[], success: string) => {
    setBusy(true)
    try {
      await saveHolidays(next)
      toast.success(success)
      res.reload()
      onChanged()
      return true
    } catch (e) {
      const f = fieldErrors(e)
      const first = Object.values(f)[0]
      setErrors(first ? { from: first } : {})
      toast.error(first ?? errorText(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  const add = async () => {
    const e: Record<string, string> = {}
    const today = todayIso()
    const last = to || from
    if (!from) e.from = 'Choose a date.'
    else if (from < today) e.from = 'Choose today or a later date.'
    else if (from > addDays(today, 730)) e.from = 'Up to 2 years ahead.'
    if (from && last < from) e.to = 'The last day is before the first.'
    const r = reason.trim()
    if (r && r.length < 2) e.reason = 'At least 2 characters, or leave it empty.'
    const days: string[] = []
    if (!Object.keys(e).length) for (let d = from; d <= last && days.length <= 62; d = addDays(d, 1)) days.push(d)
    if (days.length > 62) e.to = 'Add at most 2 months at a time.'
    setErrors(e)
    if (Object.keys(e).length) return
    const existing = new Map(upcoming.map((h) => [h.date, h.reason ?? undefined]))
    for (const d of days) existing.set(d, r || undefined)
    if (existing.size > MAX) return toast.error(`At most ${MAX} upcoming holidays.`)
    const next = [...existing.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, reason]) => ({ date, ...(reason ? { reason } : {}) }))
    if (await put(next, days.length === 1 ? 'Holiday added' : `${days.length} holiday days added`)) {
      setFrom('')
      setTo('')
      setReason('')
    }
  }

  const remove = (h: Holiday) => void put(upcoming.filter((x) => x.date !== h.date).map((x) => ({ date: x.date, ...(x.reason ? { reason: x.reason } : {}) })), 'Holiday removed')

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Panel
        title="Holidays"
        description="Whole days the store is closed. KDC+ won’t assign orders due on these days."
        actions={
          <label className="flex items-center gap-2 text-caption text-ink-500">
            <Switch checked={showPast} onCheckedChange={setShowPast} aria-label="Show past holidays" />
            Show past
          </label>
        }
        flush
      >
        {res.error ? (
          <ErrorState message={res.error} onRetry={res.reload} />
        ) : !res.data ? (
          <div className="space-y-2 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
        ) : !list.length ? (
          <EmptyState title="No holidays planned" body="Add festival days or days off so KDC+ doesn’t send orders while you’re closed." />
        ) : (
          <ul className="divide-y divide-ink-50">
            {[...upcoming, ...past].map((h) => {
              const away = daysAway(h.date)
              return (
                <li key={h.date} className={h.past ? 'flex items-center gap-3 px-5 py-3 opacity-60' : 'flex items-center gap-3 px-5 py-3'}>
                  <div className="grid size-11 shrink-0 place-items-center rounded-tile bg-caution-50 text-center text-caution-700">
                    <span className="tnum text-[15px] leading-4 font-bold">{h.date.slice(8)}</span>
                    <span className="text-micro leading-3 uppercase">{new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' }).format(new Date(`${h.date}T00:00:00Z`))}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body-sm font-medium text-ink-800">{h.reason || 'Closed'}</p>
                    <p className="text-caption text-ink-400">{dayText(h.date)}</p>
                  </div>
                  {h.past ? <StatusBadge label="Past" tone="neutral" /> : <StatusBadge label={away === 0 ? 'Today' : away === 1 ? 'Tomorrow' : `In ${away} days`} tone={away <= 1 ? 'pending' : 'info'} />}
                  {canEdit && !h.past ? (
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove holiday on ${dayText(h.date)}`} onClick={() => remove(h)} disabled={busy}>
                      <Trash2 />
                    </Button>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </Panel>
      {canEdit ? (
        <Panel title="Add a holiday" description="One day, or a range of days with the same reason.">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="hol-from">From <span className="text-critical-600">*</span></Label>
                <Input id="hol-from" type="date" value={from} min={todayIso()} max={addDays(todayIso(), 730)} onChange={(e) => setFrom(e.target.value)} className="tnum" aria-invalid={Boolean(errors.from)} />
              </div>
              <div>
                <Label htmlFor="hol-to">To</Label>
                <Input id="hol-to" type="date" value={to} min={from || todayIso()} max={addDays(todayIso(), 730)} onChange={(e) => setTo(e.target.value)} className="tnum" aria-invalid={Boolean(errors.to)} />
              </div>
            </div>
            <FieldError>{errors.from ?? errors.to}</FieldError>
            <div>
              <Label htmlFor="hol-reason">Reason</Label>
              <Input id="hol-reason" value={reason} onChange={(e) => setReason(e.target.value.slice(0, 120))} placeholder="e.g. Diwali" aria-invalid={Boolean(errors.reason)} />
              <FieldError>{errors.reason}</FieldError>
            </div>
            <Button className="w-full" onClick={() => void add()} disabled={busy}>
              <CalendarPlus />
              {busy ? 'Saving…' : 'Add holiday'}
            </Button>
          </div>
        </Panel>
      ) : (
        <Panel>
          <p className="flex items-center gap-2 text-body-sm text-ink-500"><CalendarOff className="size-4" />Ask the owner to add or remove holidays.</p>
        </Panel>
      )}
    </div>
  )
}
