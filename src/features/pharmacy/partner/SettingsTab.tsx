'use client'
import { useCallback, useState } from 'react'
import { CalendarOff, Clock4, Copy, ExternalLink, Mail, MapPin, Pause, Pencil, Play, Plus, RotateCcw, Save, ShieldCheck, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { date, dateTime, fromDateTimeInputs, toDateInput } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { updatePharmacy, type PartnerPharmacy } from '@/services/pharmacy.service'
import { clearStoreHours, getHolidays, getServiceArea, getStoreHours, getStoreProfile, hoursRows, pauseStore, resumeStore, saveHolidays, saveServiceArea, saveStoreHours, type StoreProfile, type WeekDay } from '@/services/pharmacy-partner.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { can, managesPharmacies } from '@/store/session.store'
import { Chip, StoreStatusPill, clock } from './shared'

/** A bordered block that reads the same in the partner sheet and on the full page. */
export function Card({ title, description, actions, children, className }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children?: React.ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-tile bg-white ring-1 ring-ink-100 ring-inset', className)}>
      <header className="flex flex-wrap items-start justify-between gap-2 px-4 pt-3.5">
        <div className="min-w-0">
          <h3 className="font-display text-[14px] leading-5 font-bold text-ink-900">{title}</h3>
          {description ? <p className="text-caption text-ink-400">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-1.5">{actions}</div> : null}
      </header>
      <div className="px-4 pt-2.5 pb-4">{children}</div>
    </section>
  )
}

const tabSkeleton = (
  <div className="space-y-3" aria-busy>
    <Skeleton className="h-28 w-full" />
    <Skeleton className="h-44 w-full" />
  </div>
)
export const TabSkeleton = () => tabSkeleton

/**
 * Admin → partner → Settings (Wave 3): store status with pause / resume, contact and map
 * position, the registered-pharmacist rule, opening hours, holidays and service pincodes.
 * Editing needs pharmacy.edit; everyone with pharmacy.view sees it.
 */
export function SettingsTab({ partner, onPartnerChange, onChanged }: { partner: PartnerPharmacy; onPartnerChange: (p: PartnerPharmacy) => void; onChanged?: () => void }) {
  const code = partner.id
  const fetchProfile = useCallback(() => getStoreProfile(code), [code])
  const profile = useResource(fetchProfile, code, { keepOnError: true })
  const edit = can('pharmacy.edit')
  const reload = () => {
    profile.reload()
    onChanged?.()
  }

  if (profile.error) return <ErrorState message={profile.error} onRetry={profile.reload} />
  if (!profile.data) return tabSkeleton
  const p = profile.data
  return (
    <div className="space-y-3">
      <StatusCard profile={p} active={partner.status === 'active'} edit={edit} onChange={reload} />
      <div className="grid gap-3 lg:grid-cols-2">
        <ContactCard partner={partner} profile={p} edit={edit} onSaved={(x) => { onPartnerChange(x); profile.reload() }} />
        <PharmacistCard partner={partner} edit={managesPharmacies()} onSaved={(x) => { onPartnerChange(x); profile.reload() }} />
      </div>
      <HoursCard code={code} edit={edit} onSaved={reload} />
      <div className="grid gap-3 lg:grid-cols-2">
        <HolidaysCard code={code} edit={edit} onSaved={reload} />
        <AreaCard code={code} edit={edit} onSaved={reload} />
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- status, pause / resume */

function StatusCard({ profile: p, active, edit, onChange }: { profile: StoreProfile; active: boolean; edit: boolean; onChange: () => void }) {
  const s = p.storeStatus
  const paused = Boolean(s.pause)
  const pause = () =>
    openForm<{ reason: string; untilDate: string; untilTime: string }>({
      title: `Pause new orders for ${p.name}?`,
      description: 'KDC+ won’t assign it new orders while paused. Orders it already has carry on. The pharmacy and the other admins are told.',
      fields: [
        { name: 'reason', label: 'Reason', required: true, full: true, placeholder: 'e.g. Stock taking, pharmacist on leave', validate: (v) => (String(v ?? '').trim().length < 3 ? 'At least 3 characters.' : String(v).length > 200 ? 'At most 200 characters.' : undefined) },
        { name: 'untilDate', label: 'Until (date, optional)', type: 'date', hint: 'Left empty: until someone resumes it. Up to 30 days ahead.', validate: (v) => {
          if (!v) return undefined
          const d = String(v)
          const today = toDateInput(new Date().toISOString())
          const max = toDateInput(new Date(Date.now() + 30 * 864e5).toISOString())
          return d < today ? 'Can’t be in the past.' : d > max ? 'At most 30 days ahead.' : undefined
        } },
        { name: 'untilTime', label: 'Until (time)', type: 'time', hint: 'Default 9:00 AM.' },
      ],
      submitLabel: 'Pause new orders',
      onSubmit: async (v) => {
        const until = v.untilDate ? fromDateTimeInputs(v.untilDate, v.untilTime || '09:00') : null
        if (until && new Date(until) <= new Date()) {
          toast.error('Choose a time in the future.')
          throw new Error('past')
        }
        await act(() => pauseStore(p.code, v.reason, until), 'New orders paused')
        onChange()
      },
    })
  const resume = () =>
    confirmAction({
      title: `Resume ${p.name}?`,
      description: 'It can be assigned new orders again (within its hours).',
      confirmLabel: 'Resume orders',
      onConfirm: async () => {
        await act(() => resumeStore(p.code), 'Orders resumed')
        onChange()
      },
    })
  const today = s.holidayToday ? `Holiday${s.holidayToday.reason ? `: ${s.holidayToday.reason}` : ''}` : s.today === null ? 'No hours set: always open' : s.today.length ? s.today.map((r) => `${clock(r.opens)} – ${clock(r.closes)}`).join(', ') : 'Closed today'
  return (
    <section className={cn('overflow-hidden rounded-tile ring-1 ring-inset', s.complianceHold ? 'bg-critical-50/60 ring-critical-200' : paused ? 'bg-caution-50/60 ring-caution-200' : 'bg-white ring-ink-100')}>
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <StoreStatusPill status={s} active={active} />
            {!s.acceptingOrders && !paused ? <Chip tone="warn">Not accepting orders</Chip> : null}
          </div>
          <p className="flex items-center gap-1.5 text-body-sm text-ink-700"><Clock4 className="size-4 text-ink-400" />Today: {today}</p>
          {s.pause ? <p className="text-body-sm text-caution-700">Paused{s.pause.until ? ` until ${dateTime(s.pause.until)}` : ' until resumed'}{s.pause.reason ? ` · “${s.pause.reason}”` : ''}</p> : null}
          {s.complianceHold ? <p className="text-body-sm text-critical-700">On compliance hold{s.complianceHold.since ? ` since ${date(s.complianceHold.since)}` : ''}: {s.complianceHold.reason ?? 'drug licence expired'}. Verify a renewed 20B / 21B licence (Compliance) to lift it.</p> : null}
          <p className="text-caption text-ink-400">KDC+ won’t assign it new orders while paused, on hold, or closed for the delivery window (an admin can override everything but the hold).</p>
        </div>
        {edit ? (
          paused ? (
            <Button onClick={resume}><Play />Resume orders</Button>
          ) : (
            <Button variant="secondary" onClick={pause} disabled={!active}><Pause />Pause new orders</Button>
          )
        ) : null}
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------- contact and map */

const LAT = /^-?\d{1,2}(\.\d{1,6})?$/
const LNG = /^-?\d{1,3}(\.\d{1,6})?$/

export function mapsUrl(lat: number, lng: number) {
  return `https://www.google.com/maps?q=${lat},${lng}`
}

function ContactCard({ partner, profile, edit, onSaved }: { partner: PartnerPharmacy; profile: StoreProfile; edit: boolean; onSaved: (p: PartnerPharmacy) => void }) {
  const loc = profile.location
  const open = () =>
    openForm<{ phone: string; email: string; lat: string; lng: string }>({
      title: 'Contact and map position',
      description: 'The map position is the pickup point KDC+ delivery agents navigate to. Send both, or clear both.',
      fields: [
        { name: 'phone', label: 'Phone', required: true, placeholder: '98765 43210', validate: (v) => (/^[6-9]\d{9}$/.test(String(v).replace(/\D/g, '').slice(-10)) || /^0\d{9,11}$/.test(String(v).replace(/\D/g, '')) ? undefined : 'A 10-digit mobile or a landline with STD code.') },
        { name: 'email', label: 'Email', type: 'email', placeholder: 'store@example.in', validate: (v) => (!v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v)) ? undefined : 'Enter a valid email.') },
        { name: 'lat', label: 'Latitude', placeholder: '17.432600', validate: (v, all) => (!v && !all.lng ? undefined : !LAT.test(String(v)) || Math.abs(Number(v)) > 90 ? '−90 to 90, up to 6 decimals.' : undefined) },
        { name: 'lng', label: 'Longitude', placeholder: '78.407100', validate: (v, all) => (!v && !all.lat ? undefined : !LNG.test(String(v)) || Math.abs(Number(v)) > 180 ? '−180 to 180, up to 6 decimals.' : undefined) },
      ],
      initial: { phone: partner.phone, email: profile.email ?? '', lat: loc ? String(loc.lat) : '', lng: loc ? String(loc.lng) : '' },
      submitLabel: 'Save',
      onSubmit: async (v) => {
        const r = await act(() => updatePharmacy(partner.id, { phone: v.phone.replace(/\D/g, '').slice(-10), email: v.email || null, lat: v.lat ? Number(v.lat) : null, lng: v.lng ? Number(v.lng) : null }), 'Contact details saved')
        onSaved(r)
      },
    })
  return (
    <Card title="Contact and map" description="Shown to KDC+ and on the agent’s pickup card." actions={edit ? <Button size="sm" variant="ghost" onClick={open}><Pencil />Edit</Button> : null}>
      <dl className="space-y-2 text-body-sm">
        <div className="flex items-center gap-2"><dt className="sr-only">Phone</dt><dd className="tnum text-ink-800">{profile.phone ?? partner.phone}</dd></div>
        <div className="flex items-center gap-2"><Mail className="size-4 text-ink-300" /><dt className="sr-only">Email</dt><dd className={profile.email ? 'text-ink-800' : 'text-ink-400'}>{profile.email ?? 'No email'}</dd></div>
        <div className="flex items-center gap-2">
          <MapPin className="size-4 text-ink-300" />
          <dt className="sr-only">Map position</dt>
          <dd>
            {loc ? (
              <a href={mapsUrl(loc.lat, loc.lng)} target="_blank" rel="noopener noreferrer" className="tnum inline-flex items-center gap-1 text-brand-700 hover:underline">{loc.lat.toFixed(5)}, {loc.lng.toFixed(5)}<ExternalLink className="size-3" /></a>
            ) : (
              <span className="text-caution-700">No map position: agents can’t navigate to the pickup</span>
            )}
          </dd>
        </div>
      </dl>
    </Card>
  )
}

/* ---------------------------------------------------------------- registered pharmacist rule */

function PharmacistCard({ partner, edit, onSaved }: { partner: PartnerPharmacy; edit: boolean; onSaved: (p: PartnerPharmacy) => void }) {
  const on = Boolean(partner.requirePharmacistReg)
  const [busy, setBusy] = useState(false)
  const toggle = (next: boolean) =>
    confirmAction({
      title: next ? 'Require a registered pharmacist?' : 'Stop requiring a registered pharmacist?',
      description: next ? 'Only staff with a current pharmacist registration (number and valid-until date in their staff profile, or a verified registration in Compliance) can verify prescriptions in the Partner portal.' : 'Anyone with the prescription approval permission can verify prescriptions again.',
      confirmLabel: next ? 'Require it' : 'Stop requiring',
      onConfirm: async () => {
        setBusy(true)
        try {
          onSaved(await act(() => updatePharmacy(partner.id, { requirePharmacistReg: next }), next ? 'Registered pharmacist now required' : 'Registered pharmacist no longer required'))
        } finally {
          setBusy(false)
        }
      },
    })
  return (
    <Card title="Prescription verification" description="Who may verify prescriptions in the Partner portal.">
      <label className="flex items-start gap-3">
        <Switch checked={on} onCheckedChange={toggle} disabled={!edit || busy} aria-label="Registered pharmacist required for Rx verification" className="mt-0.5" />
        <span className="min-w-0">
          <span className="block text-body-sm font-medium text-ink-800">Registered pharmacist required for Rx verification</span>
          <span className="block text-caption text-ink-500">{on ? 'On: the verifier needs a current pharmacist registration.' : 'Off: anyone with the permission can verify.'}</span>
        </span>
        <ShieldCheck className={cn('ml-auto size-5 shrink-0', on ? 'text-vital-600' : 'text-ink-200')} aria-hidden />
      </label>
    </Card>
  )
}

/* ---------------------------------------------------------------- opening hours */

const STANDARD: WeekDay['ranges'] = [{ opens: '09:00', closes: '21:00' }]
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/

function dayProblem(d: WeekDay): string | null {
  if (d.closed) return null
  if (d.ranges.length > 4) return 'Up to 4 ranges a day.'
  const sorted = [...d.ranges].sort((a, b) => a.opens.localeCompare(b.opens))
  for (const r of sorted) {
    if (!HHMM.test(r.opens) || !HHMM.test(r.closes)) return 'Enter both times.'
    if (r.closes <= r.opens) return 'Closing must be after opening.'
  }
  for (let i = 1; i < sorted.length; i++) if (sorted[i].opens < sorted[i - 1].closes) return 'Ranges overlap.'
  return null
}

function HoursCard({ code, edit, onSaved }: { code: string; edit: boolean; onSaved: () => void }) {
  const fetchHours = useCallback(() => getStoreHours(code), [code])
  const res = useResource(fetchHours, code)
  const [draft, setDraft] = useState<WeekDay[] | null>(null)
  const [errors, setErrors] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)

  if (res.error) return <Card title="Opening hours"><ErrorState message={res.error} onRetry={res.reload} /></Card>
  if (!res.data) return <Skeleton className="h-56 w-full" />
  const h = res.data
  const days = draft ?? h.days
  const editing = draft !== null
  const setDay = (wd: number, fn: (d: WeekDay) => WeekDay) => {
    setDraft((cur) => (cur ?? h.days).map((d) => (d.weekday === wd ? fn(d) : d)))
    setErrors((e) => ({ ...e, [wd]: '' }))
  }
  const start = () => setDraft(h.configured ? h.days : h.days.map((d) => ({ ...d, closed: false, ranges: STANDARD })))
  const copyMonday = () => {
    const mon = days.find((d) => d.weekday === 1)
    if (!mon) return
    setDraft(days.map((d) => (d.weekday >= 1 && d.weekday <= 5 ? { ...d, closed: mon.closed, ranges: mon.ranges.map((r) => ({ ...r })) } : d)))
  }

  async function save() {
    if (!draft) return
    const errs: Record<number, string> = {}
    for (const d of draft) {
      const p = dayProblem(d)
      if (p) errs[d.weekday] = p
    }
    setErrors(errs)
    if (Object.keys(errs).length) return toast.error('Fix the highlighted days.')
    // A day with no range is closed once any hours are set; none at all clears the hours (always open).
    const week = draft.map((d) => (!d.closed && !d.ranges.length ? { ...d, closed: true } : d))
    const empty = draft.every((d) => !d.closed && !d.ranges.length)
    setBusy(true)
    try {
      await act(() => (empty ? clearStoreHours(code) : saveStoreHours(code, week)), empty ? 'Hours cleared: always open' : 'Opening hours saved')
      setDraft(null)
      res.reload()
      onSaved()
    } catch (e) {
      if (e instanceof ApiError) {
        const rows = hoursRows(week)
        const back: Record<number, string> = {}
        for (const [k, m] of Object.entries(e.fields)) {
          const i = /^hours\.(\d+)/.exec(k)?.[1]
          if (i !== undefined && rows[Number(i)]) back[rows[Number(i)].weekday] = m[0]
        }
        setErrors(back)
      }
    } finally {
      setBusy(false)
    }
  }
  const clear = () =>
    confirmAction({
      title: 'Clear the opening hours?',
      description: 'With no hours set the store counts as always open (holidays and pauses still apply).',
      confirmLabel: 'Clear hours',
      destructive: true,
      onConfirm: async () => {
        await act(() => clearStoreHours(code), 'Hours cleared: always open')
        setDraft(null)
        res.reload()
        onSaved()
      },
    })

  return (
    <Card
      title="Opening hours"
      description={`${h.configured ? 'Weekly hours' : 'No hours set (always open)'} · ${h.timezone}`}
      actions={
        edit ? (
          editing ? (
            <>
              <Button size="sm" variant="ghost" onClick={copyMonday} title="Copy Monday to Tuesday–Friday"><Copy />Monday to weekdays</Button>
              <Button size="sm" variant="secondary" onClick={() => { setDraft(null); setErrors({}) }} disabled={busy}>Cancel</Button>
              <Button size="sm" onClick={() => void save()} disabled={busy}><Save />{busy ? 'Saving…' : 'Save hours'}</Button>
            </>
          ) : (
            <>
              {h.configured ? <Button size="sm" variant="ghost" onClick={clear}><RotateCcw />Clear</Button> : null}
              <Button size="sm" variant="secondary" onClick={start}><Pencil />{h.configured ? 'Edit hours' : 'Set hours'}</Button>
            </>
          )
        ) : null
      }
    >
      {!h.configured && !editing ? (
        <p className="rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600">No hours set: KDC+ treats the store as always open. Set hours so orders aren’t assigned while it’s closed.</p>
      ) : (
        <ul className="divide-y divide-ink-50">
          {[...days.filter((d) => d.weekday !== 0), ...days.filter((d) => d.weekday === 0)].map((d) => (
            <li key={d.weekday} className="flex flex-wrap items-start gap-x-3 gap-y-1.5 py-2">
              <span className="w-24 shrink-0 pt-1 text-body-sm font-medium text-ink-800">{d.label}</span>
              {editing ? (
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-2 text-caption text-ink-600">
                      <Switch checked={!d.closed} onCheckedChange={(open) => setDay(d.weekday, (x) => ({ ...x, closed: !open, ranges: open && !x.ranges.length ? STANDARD.map((r) => ({ ...r })) : open ? x.ranges : [] }))} aria-label={`${d.label} open`} />
                      {d.closed ? 'Closed' : 'Open'}
                    </label>
                    {!d.closed
                      ? d.ranges.map((r, i) => (
                          <span key={i} className="inline-flex items-center gap-1 rounded-chip bg-ink-50 px-1.5 py-1">
                            <Input type="time" value={r.opens} onChange={(e) => setDay(d.weekday, (x) => ({ ...x, ranges: x.ranges.map((y, j) => (j === i ? { ...y, opens: e.target.value } : y)) }))} className="tnum h-7 w-[7.5rem] px-2" aria-label={`${d.label} range ${i + 1} opens`} />
                            <span className="text-ink-400">–</span>
                            <Input type="time" value={r.closes === '24:00' ? '23:59' : r.closes} onChange={(e) => setDay(d.weekday, (x) => ({ ...x, ranges: x.ranges.map((y, j) => (j === i ? { ...y, closes: e.target.value === '23:59' ? '24:00' : e.target.value } : y)) }))} className="tnum h-7 w-[7.5rem] px-2" aria-label={`${d.label} range ${i + 1} closes`} />
                            <button type="button" className="grid size-6 place-items-center rounded-full text-ink-400 hover:bg-white hover:text-critical-600" aria-label={`Remove ${d.label} range ${i + 1}`} onClick={() => setDay(d.weekday, (x) => ({ ...x, ranges: x.ranges.filter((_, j) => j !== i) }))}><X className="size-3.5" /></button>
                          </span>
                        ))
                      : null}
                    {!d.closed && d.ranges.length < 4 ? (
                      <Button type="button" size="sm" variant="ghost" aria-label={`Add a range to ${d.label}`} onClick={() => setDay(d.weekday, (x) => ({ ...x, ranges: [...x.ranges, x.ranges.length ? { opens: x.ranges[x.ranges.length - 1].closes === '24:00' ? '23:00' : x.ranges[x.ranges.length - 1].closes, closes: '24:00' } : { ...STANDARD[0] }] }))}><Plus />Range</Button>
                    ) : null}
                  </div>
                  {errors[d.weekday] ? <p className="text-caption text-critical-700">{errors[d.weekday]}</p> : null}
                </div>
              ) : (
                <span className={cn('tnum pt-1 text-body-sm', d.closed || !d.ranges.length ? 'text-ink-400' : 'text-ink-700')}>{d.closed || !d.ranges.length ? 'Closed' : d.ranges.map((r) => `${clock(r.opens)} – ${clock(r.closes)}`).join(' · ')}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing ? <p className="mt-2 text-caption text-ink-400">Up to 4 ranges a day; 11:59 PM closes at midnight. Overnight hours: close at midnight and open the next day at 12:00 AM.</p> : null}
    </Card>
  )
}

/* ---------------------------------------------------------------- holidays */

function HolidaysCard({ code, edit, onSaved }: { code: string; edit: boolean; onSaved: () => void }) {
  const [all, setAll] = useState(false)
  const fetchHolidays = useCallback(() => getHolidays(code, all), [code, all])
  const res = useResource(fetchHolidays, `${code}:${all}`)
  const upcoming = (res.data ?? []).filter((h) => !h.past)
  const save = async (list: { date: string; reason: string | null }[], msg: string) => {
    await act(() => saveHolidays(code, list), msg)
    res.reload()
    onSaved()
  }
  const add = () =>
    openForm<{ date: string; reason: string }>({
      title: 'Add a holiday',
      description: 'The store is closed all day. Orders for that delivery day aren’t assigned to it (an admin can override).',
      fields: [
        { name: 'date', label: 'Date', type: 'date', required: true, validate: (v) => {
          const d = String(v ?? '')
          const today = toDateInput(new Date().toISOString())
          const max = toDateInput(new Date(Date.now() + 730 * 864e5).toISOString())
          return d < today ? 'Today or later.' : d > max ? 'Within 2 years.' : upcoming.some((h) => h.date === d) ? 'Already a holiday.' : undefined
        } },
        { name: 'reason', label: 'Reason (optional)', placeholder: 'e.g. Diwali', validate: (v) => (v && String(v).trim().length < 2 ? 'At least 2 characters.' : undefined) },
      ],
      submitLabel: 'Add holiday',
      onSubmit: (v) => save([...upcoming, { date: v.date, reason: v.reason || null }].sort((a, b) => a.date.localeCompare(b.date)), 'Holiday added'),
    })
  const remove = (d: string) => confirmAction({ title: `Remove the holiday on ${date(d)}?`, confirmLabel: 'Remove', destructive: true, onConfirm: () => save(upcoming.filter((h) => h.date !== d), 'Holiday removed') })
  return (
    <Card
      title="Holidays"
      description="Whole days closed."
      actions={
        <>
          <Button size="sm" variant="ghost" onClick={() => setAll((x) => !x)} aria-pressed={all}>{all ? 'Hide past' : 'Show past'}</Button>
          {edit ? <Button size="sm" variant="secondary" onClick={add}><Plus />Add</Button> : null}
        </>
      }
    >
      {res.error ? (
        <ErrorState message={res.error} onRetry={res.reload} />
      ) : !res.data ? (
        <Skeleton className="h-16 w-full" />
      ) : !res.data.length ? (
        <p className="flex items-center gap-2 text-body-sm text-ink-400"><CalendarOff className="size-4" />No {all ? '' : 'upcoming '}holidays.</p>
      ) : (
        <ul className="divide-y divide-ink-50">
          {res.data.map((h) => (
            <li key={h.date} className={cn('flex items-center gap-3 py-1.5', h.past && 'opacity-60')}>
              <span className="tnum w-28 shrink-0 text-body-sm font-medium text-ink-800">{date(h.date)}</span>
              <span className="w-10 shrink-0 text-caption text-ink-400">{h.weekday.slice(0, 3)}</span>
              <span className="min-w-0 flex-1 truncate text-body-sm text-ink-600">{h.reason ?? '—'}</span>
              {edit && !h.past ? <Button size="icon-sm" variant="ghost" aria-label={`Remove ${date(h.date)}`} onClick={() => remove(h.date)}><Trash2 /></Button> : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/* ---------------------------------------------------------------- service area */

function AreaCard({ code, edit, onSaved }: { code: string; edit: boolean; onSaved: () => void }) {
  const fetchArea = useCallback(() => getServiceArea(code), [code])
  const res = useResource(fetchArea, code)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const pins = res.data?.pincodes ?? []
  const save = async (next: string[], msg: string) => {
    setBusy(true)
    try {
      await act(() => saveServiceArea(code, next), msg)
      res.reload()
      onSaved()
      return true
    } catch (e) {
      setError(errorText(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    const wanted = text.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean)
    if (!wanted.length) return
    const bad = wanted.filter((x) => !/^[1-9]\d{5}$/.test(x))
    if (bad.length) return setError(`Not a 6-digit PIN code: ${bad.join(', ')}`)
    const next = Array.from(new Set([...pins, ...wanted])).sort()
    if (next.length > 500) return setError('Up to 500 PIN codes.')
    setError(null)
    if (await save(next, wanted.length === 1 ? `${wanted[0]} added` : `${wanted.length} PIN codes added`)) setText('')
  }
  const remove = (pin: string) => void save(pins.filter((x) => x !== pin), `${pin} removed`)
  const clearAll = () => confirmAction({ title: 'Remove every PIN code?', description: 'With no service area the pharmacy can be assigned anywhere (with a “no service area” warning), but it no longer makes any PIN code serviceable at checkout.', confirmLabel: 'Remove all', destructive: true, onConfirm: async () => void (await save([], 'Service area cleared')) })
  return (
    <Card title="Delivery area" description={res.data ? `${pins.length ? `${pins.length} PIN code${pins.length === 1 ? '' : 's'}` : 'No PIN codes set'}${res.data.storePincode ? ` · store ${res.data.storePincode}` : ''}${res.data.coverageKm ? ` · ${res.data.coverageKm} km radius` : ''}` : undefined} actions={edit && pins.length ? <Button size="sm" variant="ghost" onClick={clearAll} disabled={busy}>Clear all</Button> : null}>
      {res.error ? (
        <ErrorState message={res.error} onRetry={res.reload} />
      ) : !res.data ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <>
          {pins.length ? (
            <ul className="flex flex-wrap gap-1.5" aria-label="Service PIN codes">
              {pins.map((pin) => (
                <li key={pin} className="tnum inline-flex h-7 items-center gap-1 rounded-chip bg-brand-50 pr-1 pl-2.5 text-caption font-medium text-brand-700 ring-1 ring-brand-100 ring-inset">
                  {pin}
                  {edit ? <button type="button" disabled={busy} onClick={() => remove(pin)} className="grid size-5 place-items-center rounded-full hover:bg-white" aria-label={`Remove ${pin}`}><X className="size-3" /></button> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700">No PIN codes: assigning shows a “no service area” warning, and once any pharmacy lists PIN codes this one doesn’t make a PIN code serviceable at checkout.</p>
          )}
          {edit ? (
            <form onSubmit={add} className="mt-3 flex gap-2">
              <Input value={text} onChange={(e) => { setText(e.target.value); setError(null) }} placeholder="Add PIN codes, e.g. 500034, 500033" aria-label="Add PIN codes" inputMode="numeric" className="tnum h-9" aria-invalid={Boolean(error)} />
              <Button type="submit" variant="secondary" disabled={busy || !text.trim()}><Plus />Add</Button>
            </form>
          ) : null}
          {error ? <p role="alert" className="mt-1 text-caption text-critical-700">{error}</p> : null}
        </>
      )}
    </Card>
  )
}
