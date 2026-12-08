'use client'
import { useCallback, useState } from 'react'
import { Plus, Save, Trash2 } from 'lucide-react'
import { ErrorState, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { count, date } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { COLLECTION_WINDOWS, getCapacity, getServiceAreas, setCapacity, setServiceAreas, WEEKDAYS, type Capacity } from '@/services/portal/labs'
import { confirmAction } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import { FieldMsg, today } from './shared'

const PIN = /^[1-9]\d{5}$/

/* ---------------------------------------------------------------- service areas */

/** Pincodes for home collection. None = the whole city (as before). */
export function ServiceAreasPanel({ lab, onChanged }: { lab: string; onChanged: () => void }) {
  const fetchAreas = useCallback(() => getServiceAreas(lab), [lab])
  const res = useResource(fetchAreas, lab)
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const edit = can('labs.edit')

  if (res.error) return <Panel><ErrorState message={res.error} onRetry={res.reload} /></Panel>
  if (!res.data) return <Panel><Skeleton className="h-40 w-full" /></Panel>
  const a = res.data
  const draft = text ?? a.pincodes.join('\n')
  const tokens = draft.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean)
  const valid = [...new Set(tokens.filter((t) => PIN.test(t)))].sort()
  const invalid = [...new Set(tokens.filter((t) => !PIN.test(t)))]
  const dupes = tokens.length - new Set(tokens).size
  const changed = valid.join(',') !== [...a.pincodes].sort().join(',')

  async function save(pincodes: string[]) {
    setBusy(true)
    try {
      await act(() => setServiceAreas(lab, pincodes), pincodes.length ? `${count(pincodes.length)} pincodes saved` : `Serves the whole of ${a.city}`)
      setText(null)
      setError(undefined)
      res.reload()
      onChanged()
    } catch (e) {
      setError(e instanceof ApiError ? (Object.values(e.fields)[0]?.[0] ?? errorText(e)) : errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Service areas" description={a.servesWholeCity ? `Home collection anywhere in ${a.city} (no pincodes set).` : `Home collection only in these ${count(a.pincodes.length)} pincodes of ${a.city}.`}>
      {edit ? (
        <>
          <Label htmlFor="pins">Pincodes</Label>
          <Textarea id="pins" value={draft} onChange={(e) => setText(e.target.value)} placeholder={'Paste pincodes: one per line, or separated by commas or spaces.\n500034\n500033'} className="tnum min-h-40" aria-invalid={Boolean(error) || invalid.length > 0} />
          <p className="tnum mt-1 text-caption text-ink-500">
            {count(valid.length)} valid{dupes ? ` · ${dupes} duplicate${dupes === 1 ? '' : 's'} ignored` : ''}
            {invalid.length ? <span className="text-critical-700"> · not 6-digit pincodes: {invalid.slice(0, 8).join(', ')}{invalid.length > 8 ? '…' : ''}</span> : null}
          </p>
          <FieldMsg error={error} />
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            {a.pincodes.length ? <Button variant="secondary" disabled={busy} onClick={() => confirmAction({ title: `Serve the whole of ${a.city}?`, description: 'The pincode list is cleared; home collection is offered anywhere in the city.', confirmLabel: 'Clear pincodes', onConfirm: () => save([]) })}>Serve whole city</Button> : null}
            {text !== null && changed ? <Button variant="ghost" onClick={() => setText(null)} disabled={busy}>Discard</Button> : null}
            <Button onClick={() => save(valid)} disabled={busy || !changed || invalid.length > 0}><Save />{busy ? 'Saving…' : 'Save pincodes'}</Button>
          </div>
        </>
      ) : a.pincodes.length ? (
        <ul className="flex flex-wrap gap-1.5">{a.pincodes.map((p) => <li key={p} className="tnum rounded-chip bg-ink-50 px-2 py-0.5 text-caption text-ink-700">{p}</li>)}</ul>
      ) : null}
    </Panel>
  )
}

/* ---------------------------------------------------------------- capacity */

type Grid = Record<string, string> // `${weekday}|${window}` → capacity text ('' = the lab default)
const cell = (d: number, w: string) => `${d}|${w}`

/** Bookings per window by weekday (blank = the lab default), the cut-off and blackout days. */
export function CapacityPanel({ lab, onChanged }: { lab: string; onChanged: () => void }) {
  const fetchCap = useCallback(() => getCapacity(lab), [lab])
  const res = useResource(fetchCap, lab)
  if (res.error) return <Panel><ErrorState message={res.error} onRetry={res.reload} /></Panel>
  if (!res.data) return <Panel><Skeleton className="h-64 w-full" /></Panel>
  return <CapacityEditor key={JSON.stringify(res.data)} lab={lab} cap={res.data} onSaved={() => { res.reload(); onChanged() }} />
}

function CapacityEditor({ lab, cap, onSaved }: { lab: string; cap: Capacity; onSaved: () => void }) {
  const [def, setDef] = useState(String(cap.defaultCapacity))
  const [cutoff, setCutoff] = useState(String(cap.cutoffMinutes))
  const [grid, setGrid] = useState<Grid>(() => Object.fromEntries(cap.overrides.map((o) => [cell(o.weekday, o.windowStart), String(o.capacity)])))
  const [blackouts, setBlackouts] = useState(cap.blackouts.map((b) => ({ ...b })))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const edit = can('labs.edit')

  const int = (s: string, min: number, max: number) => (/^\d+$/.test(s.trim()) && Number(s) >= min && Number(s) <= max ? Number(s) : null)

  async function save() {
    const e: Record<string, string> = {}
    const d = int(def, 0, 200)
    if (d === null) e.defaultCapacity = 'A whole number from 0 to 200.'
    const c = int(cutoff, 0, 1440)
    if (c === null) e.cutoffMinutes = 'Minutes from 0 to 1440 (24 hours).'
    const overrides: Capacity['overrides'] = []
    const at: string[] = []
    for (const [k, v] of Object.entries(grid)) {
      if (!v.trim()) continue
      const n = int(v, 0, 200)
      if (n === null) e[k] = '0–200'
      else {
        const [wd, w] = k.split('|')
        overrides.push({ weekday: Number(wd), windowStart: w, capacity: n })
        at.push(k)
      }
    }
    // Blank rows are left out; errors stay keyed by the row's place on screen.
    const kept = blackouts.map((b, i) => ({ b, i })).filter(({ b }) => b.date || b.reason.trim())
    const bl = kept.map(({ b }) => b)
    kept.forEach(({ b, i }) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date)) e[`blackouts.${i}.date`] = 'Choose the date.'
      if (b.reason.trim().length < 2) e[`blackouts.${i}.reason`] = 'Say why the lab is closed.'
    })
    if (new Set(bl.map((b) => b.date)).size !== bl.length) e.blackouts = 'Each date once.'
    setErrors(e)
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      await act(() => setCapacity(lab, { defaultCapacity: d!, cutoffMinutes: c!, overrides, blackouts: bl.map((b) => ({ date: b.date, reason: b.reason.trim() })) }), 'Capacity saved')
      onSaved()
    } catch (err) {
      if (err instanceof ApiError) {
        // overrides.<i>.<field> → the grid cell it came from.
        setErrors(Object.fromEntries(Object.entries(err.fields).map(([k, v]) => {
          const m = /^overrides\.(\d+)/.exec(k)
          const b = /^blackouts\.(\d+)(.*)$/.exec(k)
          return [m ? (at[Number(m[1])] ?? k) : b ? `blackouts.${kept[Number(b[1])]?.i ?? b[1]}${b[2]}` : k, v[0]]
        })))
      }
    } finally {
      // Saving the same values reloads the same data, so the editor isn't remounted.
      setBusy(false)
    }
  }

  const fallback = int(def, 0, 200)
  return (
    <Panel title="Capacity" description="Bookings each one-hour window takes, home collection and lab visits together. A blank cell uses the default; 0 closes the window.">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
        <div>
          <Label htmlFor="cap-def">Default per window</Label>
          <Input id="cap-def" type="number" min={0} max={200} value={def} onChange={(e) => setDef(e.target.value)} disabled={!edit} aria-invalid={Boolean(errors.defaultCapacity)} className="tnum" />
          <FieldMsg error={errors.defaultCapacity} />
        </div>
        <div>
          <Label htmlFor="cap-cut">Cut-off (minutes before start)</Label>
          <Input id="cap-cut" type="number" min={0} max={1440} value={cutoff} onChange={(e) => setCutoff(e.target.value)} disabled={!edit} aria-invalid={Boolean(errors.cutoffMinutes)} className="tnum" />
          <FieldMsg error={errors.cutoffMinutes} hint="Up to 1440 (the day before)." />
        </div>
      </div>

      <div className="scrollbar-thin mt-4 overflow-x-auto">
        <table className="text-body-sm">
          <thead>
            <tr className="text-caption text-ink-400">
              <th className="px-1 py-1 text-left font-medium">Day</th>
              {COLLECTION_WINDOWS.map((w) => <th key={w} className="tnum px-1 py-1 font-medium">{w}</th>)}
            </tr>
          </thead>
          <tbody>
            {WEEKDAYS.map((name, d) => (
              <tr key={name}>
                <th scope="row" className="px-1 py-0.5 text-left font-medium text-ink-600">{name}</th>
                {COLLECTION_WINDOWS.map((w) => {
                  const k = cell(d, w)
                  return (
                    <td key={w} className="px-0.5 py-0.5">
                      <Input value={grid[k] ?? ''} onChange={(e) => setGrid((g) => ({ ...g, [k]: e.target.value }))} disabled={!edit} inputMode="numeric" placeholder={fallback === null ? '' : String(fallback)} aria-label={`${name} ${w} capacity`} aria-invalid={Boolean(errors[k])} title={errors[k]} className={cn('tnum h-8 w-14 text-center', grid[k]?.trim() && 'bg-brand-50/60 font-medium', grid[k]?.trim() === '0' && 'bg-ink-50 text-ink-400')} />
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {Object.keys(errors).some((k) => k.includes('|')) ? <p className="mt-1 text-caption text-critical-700">Some cells aren’t whole numbers from 0 to 200 (outlined).</p> : null}
      </div>

      <div className="mt-5">
        <div className="mb-1 flex items-center justify-between">
          <Label className="mb-0">Blackout days (lab closed)</Label>
          {edit ? <Button variant="ghost" size="sm" onClick={() => setBlackouts((b) => [...b, { date: '', reason: '' }])}><Plus />Add day</Button> : null}
        </div>
        {blackouts.length ? (
          <ul className="space-y-1.5">
            {blackouts.map((b, i) => (
              <li key={i} className="flex flex-wrap items-start gap-2">
                <div>
                  <Input type="date" value={b.date} min={today()} onChange={(e) => setBlackouts((xs) => xs.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))} disabled={!edit} aria-label={`Blackout ${i + 1} date`} aria-invalid={Boolean(errors[`blackouts.${i}.date`])} className="w-[160px]" />
                  <FieldMsg error={errors[`blackouts.${i}.date`]} hint={b.date && b.date < today() ? `Past (${date(b.date)})` : undefined} />
                </div>
                <div className="min-w-[200px] flex-1">
                  <Input value={b.reason} onChange={(e) => setBlackouts((xs) => xs.map((x, j) => (j === i ? { ...x, reason: e.target.value } : x)))} disabled={!edit} placeholder="Reason, e.g. Diwali" aria-label={`Blackout ${i + 1} reason`} aria-invalid={Boolean(errors[`blackouts.${i}.reason`])} />
                  <FieldMsg error={errors[`blackouts.${i}.reason`]} />
                </div>
                {edit ? <Button variant="ghost" size="icon-sm" aria-label={`Remove blackout ${i + 1}`} onClick={() => setBlackouts((xs) => xs.filter((_, j) => j !== i))}><Trash2 /></Button> : null}
              </li>
            ))}
          </ul>
        ) : <p className="text-caption text-ink-400">No blackout days.</p>}
        <FieldMsg error={errors.blackouts} />
      </div>

      {edit ? <div className="mt-4 flex justify-end"><Button onClick={save} disabled={busy}><Save />{busy ? 'Saving…' : 'Save capacity'}</Button></div> : null}
    </Panel>
  )
}
