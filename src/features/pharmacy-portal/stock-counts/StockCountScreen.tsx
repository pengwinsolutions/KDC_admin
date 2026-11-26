'use client'
import Link from 'next/link'
import { useCallback, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeft, Ban, CheckCircle2, EyeOff, Minus, Plus, RotateCcw, Save, Search, Send } from 'lucide-react'
import { ErrorState, KV, PageHeader, Panel, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { count, dateTime, rupee } from '@/lib/format'
import { cn } from '@/lib/utils'
import { COUNT_STATUS_LABEL, COUNT_TONE, type StockCount, type StockCountLine } from '@/services/portal/stock-control'
import { ExpiryChip } from '../../inventory/shared'
import { inFlight, useInFlight } from '../../kdc-store/in-flight'
import { Progress } from '../../kdc-store/progress'
import { useStoreCaps, useStoreScope } from '../store-scope'
import { countAbilities, countActions, countKey } from './count-actions'
import { scopeText } from './StockCountsScreen'

const valid = (v: string) => v.trim() !== '' && /^\d+$/.test(v.trim()) && Number(v) <= 1_000_000

/** One stock count: blind count entry while counting, the variance review for approvers, the result once approved. */
export function StockCountScreen({ code }: { code: string }) {
  const { href, stock } = useStoreScope()
  const caps = useStoreCaps()
  const fetchCount = useCallback(() => stock.getStockCount(code), [stock, code])
  const res = useResource(fetchCount, code)
  const [updated, setUpdated] = useState<StockCount | null>(null)
  const [version, setVersion] = useState(0)
  const c = updated && updated.code === res.data?.code ? updated : res.data
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!c) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }
  return (
    <>
      <Link href={href('/stock-counts')} className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
        <ArrowLeft className="size-3.5" />
        Stock counts
      </Link>
      {/* Remount on a new server state so typed entries start from what was saved. */}
      <CountView key={`${c.code}:${version}`} count={c} onChange={(x) => (setUpdated(x), setVersion((v) => v + 1))} caps={caps} />
    </>
  )
}

function CountView({ count: c, onChange, caps }: { count: StockCount; onChange: (c: StockCount) => void; caps: ReturnType<typeof useStoreCaps> }) {
  const { stock } = useStoreScope()
  const can = countAbilities(c, caps)
  const [typed, setTyped] = useState<Record<string, string>>(() => Object.fromEntries(c.lines.map((l) => [l.id, l.countedQty === null ? '' : String(l.countedQty)])))
  const [notes, setNotes] = useState<Record<string, string>>(() => Object.fromEntries(c.lines.map((l) => [l.id, l.note ?? ''])))
  const [q, setQ] = useState('')
  const [uncountedOnly, setUncountedOnly] = useState(false)
  const [diffOnly, setDiffOnly] = useState(false)
  const [lineErrors, setLineErrors] = useState<Record<string, string>>({})
  const saving = useInFlight(countKey('save', c.code))
  const done = onChange
  const actions = countActions(stock, done, (e) => {
    // 409 errors.lines.<lineId>: a batch would go below what is reserved.
    if (e instanceof ApiError) setLineErrors(Object.fromEntries(Object.entries(e.fields).filter(([k]) => k.startsWith('lines.')).map(([k, v]) => [k.slice(6), v[0]])))
  })

  const dirty = c.lines.filter((l) => (typed[l.id] ?? '') !== (l.countedQty === null ? '' : String(l.countedQty)) || (notes[l.id] ?? '') !== (l.note ?? ''))
  const invalid = dirty.filter((l) => (typed[l.id] ?? '') !== '' && !valid(typed[l.id]))
  const countedNow = c.lines.filter((l) => valid(typed[l.id] ?? '')).length

  const save = async (quiet = false) => {
    const entries = dirty.filter((l) => valid(typed[l.id] ?? '')).map((l) => ({ lineId: l.id, countedQty: Number(typed[l.id]), note: notes[l.id] ?? null }))
    if (invalid.length) {
      toast.error('Counts are whole packs (0 or more).')
      throw new Error('invalid')
    }
    if (!entries.length) {
      if (!quiet) toast.message('Nothing new to save.')
      return
    }
    try {
      const r = await inFlight(countKey('save', c.code), () => stock.enterCounts(c.code, entries))
      if (!quiet) toast.success(`${entries.length} count${entries.length === 1 ? '' : 's'} saved`)
      done(r)
    } catch (e) {
      toast.error(errorText(e))
      throw e
    }
  }

  const term = q.trim().toLowerCase()
  const shown = c.lines.filter((l) => (!uncountedOnly || !valid(typed[l.id] ?? '')) && (!diffOnly || (l.variance !== null && l.variance !== 0)) && (!term || `${l.name} ${l.medicineCode} ${l.batchNo} ${l.rackLocation ?? ''}`.toLowerCase().includes(term)))
  const groups = useMemo(() => {
    const m = new Map<string, StockCountLine[]>()
    for (const l of shown) m.set(l.rackLocation || 'No rack', [...(m.get(l.rackLocation || 'No rack') ?? []), l])
    return [...m.entries()]
  }, [shown])

  // Variances (approvers and closed counts).
  const withVariance = c.lines.filter((l) => l.variance !== null && l.variance !== 0)
  const packsIn = withVariance.reduce((t, l) => t + Math.max(0, l.variance ?? 0), 0)
  const packsOut = withVariance.reduce((t, l) => t + Math.max(0, -(l.variance ?? 0)), 0)
  const value = c.lines.reduce((t, l) => t + (l.varianceValue ?? 0), 0)
  const hasValue = c.lines.some((l) => l.varianceValue !== null)
  const moved = c.lines.filter((l) => l.onHandNow !== null && l.expectedQty !== null && l.onHandNow !== l.expectedQty)
  const summary = `${count(withVariance.length)} of ${count(c.lines.length)} batches differ: +${count(packsIn)} / −${count(packsOut)} packs${hasValue ? ` (${value < 0 ? '−' : '+'}${rupee(Math.abs(value))} at cost)` : ''}.`
  const ended = c.status === 'cancelled' ? c.cancelReason : null

  return (
    <>
      <PageHeader
        title={c.code}
        description={[scopeText(c), c.createdBy ? `started by ${c.createdBy}, ${dateTime(c.createdAt)}` : null].filter(Boolean).join(' · ')}
        actions={
          <>
            <StatusBadge label={COUNT_STATUS_LABEL[c.status] ?? c.status} tone={COUNT_TONE[c.status] ?? 'neutral'} />
            {can.cancel ? <Button variant="destructive-soft" onClick={() => actions.cancel(c)}><Ban />Cancel</Button> : null}
            {can.reopen ? <Button variant="secondary" onClick={() => actions.reopen(c)}><RotateCcw />Send back</Button> : null}
            {can.enter ? <Button variant="secondary" onClick={() => void save().catch(() => undefined)} disabled={saving || !dirty.length}><Save />{saving ? 'Saving…' : 'Save counts'}</Button> : null}
            {can.submit ? <Button onClick={() => actions.submit(c, () => save(true))} disabled={countedNow < c.lines.length || saving}><Send />Submit</Button> : null}
            {can.approve ? <Button variant="success" onClick={() => actions.approve(c, summary)}><CheckCircle2 />Approve</Button> : null}
          </>
        }
      />
      {c.note ? <p className="mb-4 rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600">{c.note}</p> : null}
      {ended ? <p className="mb-4 rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600" role="status">Cancelled: {ended}</p> : null}
      {c.status === 'submitted' && !caps.countApprove ? <p className="mb-4 rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700" role="status">Submitted{c.submittedBy ? ` by ${c.submittedBy}` : ''}. Someone with approval rights (inventory.approve) reviews it.</p> : null}
      {c.status === 'submitted' && caps.countApprove ? <p className="mb-4 rounded-chip bg-brand-50 px-3 py-2 text-caption text-brand-700" role="status">Submitted{c.submittedBy ? ` by ${c.submittedBy}` : ''}, {dateTime(c.submittedAt)}. Review the differences, then approve to post them, or send the count back.</p> : null}

      <StatRow count={c.showsExpected ? 4 : 2}>
        <StatTile label="Counted" value={`${count(c.status === 'counting' ? countedNow : c.countedLines)} / ${count(c.lines.length)}`} hint={c.lines.length ? `${Math.round(((c.status === 'counting' ? countedNow : c.countedLines) / c.lines.length) * 100)}% of the batches` : undefined} />
        {c.showsExpected ? <StatTile label="Batches that differ" value={count(withVariance.length)} alert={withVariance.length > 0 && c.status !== 'approved'} hint={c.status === 'counting' ? 'from saved counts' : undefined} /> : <StatTile label="Counting" value={<span className="inline-flex items-center gap-1.5"><EyeOff className="size-4 text-ink-400" aria-hidden />Blind</span>} hint="Count what is on the shelf; expected quantities are hidden." />}
        {c.showsExpected ? <StatTile label="Packs in / out" value={<span><span className="text-vital-700">+{count(c.result?.packsIn ?? packsIn)}</span> / <span className="text-critical-700">−{count(c.result?.packsOut ?? packsOut)}</span></span>} /> : null}
        {c.showsExpected ? <StatTile label="Value at cost" value={hasValue || c.result?.varianceValue != null ? `${(c.result?.varianceValue ?? value) < 0 ? '−' : '+'}${rupee(Math.abs(c.result?.varianceValue ?? value))}` : '—'} hint={hasValue ? 'counted − expected, at purchase cost' : 'needs cost access'} /> : null}
      </StatRow>

      {moved.length && (c.status === 'counting' || c.status === 'submitted') ? (
        <p className="mb-4 rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700" role="status">Stock moved on {moved.length} batch{moved.length === 1 ? '' : 'es'} since the count started (orders, receipts). The approved difference is applied to the batch as it is at approval.</p>
      ) : null}

      <Panel
        title={c.status === 'counting' && can.enter ? 'Count entry' : 'Lines'}
        description={c.status === 'counting' && can.enter ? 'Type the packs you see for each batch (0 if none). Save as you go; submit when every batch is counted.' : c.showsExpected ? 'Counted against expected (on hand when the count started).' : undefined}
        flush
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-ink-50 px-4 py-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-300" aria-hidden />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find medicine, batch or rack" aria-label="Find a line" className="pl-9" />
          </div>
          {c.status === 'counting' ? (
            <label className="inline-flex items-center gap-2 text-caption text-ink-600">
              <Switch checked={uncountedOnly} onCheckedChange={setUncountedOnly} aria-label="Only batches not counted yet" />
              Not counted yet
            </label>
          ) : null}
          {c.showsExpected && c.status !== 'counting' ? (
            <label className="inline-flex items-center gap-2 text-caption text-ink-600">
              <Switch checked={diffOnly} onCheckedChange={setDiffOnly} aria-label="Only batches that differ" />
              Only differences ({count(withVariance.length)})
            </label>
          ) : null}
        </div>
        {!shown.length ? (
          <p className="px-4 py-10 text-center text-body-sm text-ink-500">{uncountedOnly ? 'Every batch is counted.' : diffOnly ? 'No batch differs from what was expected.' : 'No line matches.'}</p>
        ) : (
          groups.map(([rack, ls]) => (
            <section key={rack} aria-label={rack}>
              <h3 className="sticky top-0 z-[1] bg-ink-50/90 px-4 py-1.5 text-micro font-semibold tracking-wide text-ink-500 uppercase backdrop-blur">{rack} <span className="font-normal normal-case">· {ls.length}</span></h3>
              <ul className="divide-y divide-ink-50">
                {ls.map((l) => (
                  <CountLine
                    key={l.id}
                    line={l}
                    editable={can.enter}
                    showsExpected={c.showsExpected}
                    value={typed[l.id] ?? ''}
                    note={notes[l.id] ?? ''}
                    error={lineErrors[l.id]}
                    onValue={(v) => setTyped((t) => ({ ...t, [l.id]: v }))}
                    onNote={(v) => setNotes((t) => ({ ...t, [l.id]: v }))}
                  />
                ))}
              </ul>
            </section>
          ))
        )}
      </Panel>

      {can.enter ? (
        <div className="sticky bottom-0 z-10 -mx-3 mt-4 flex items-center gap-3 border-t border-ink-100 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-4 lg:hidden">
          <div className="min-w-0 flex-1">
            <div className="tnum text-caption text-ink-600">{count(countedNow)} of {count(c.lines.length)} counted{dirty.length ? ` · ${dirty.length} unsaved` : ''}</div>
            <Progress value={countedNow} max={c.lines.length} label="Batches counted" />
          </div>
          <Button variant="secondary" size="lg" onClick={() => void save().catch(() => undefined)} disabled={saving || !dirty.length}><Save />Save</Button>
          {can.submit ? <Button size="lg" onClick={() => actions.submit(c, () => save(true))} disabled={countedNow < c.lines.length || saving}><Send />Submit</Button> : null}
        </div>
      ) : null}

      {c.status !== 'counting' ? (
        <Panel title="History" className="mt-4">
          <KV
            items={[
              ['Started', [dateTime(c.createdAt), c.createdBy].filter((x) => x && x !== '—').join(' · ') || '—'],
              ...(c.submittedAt ? ([['Submitted', [dateTime(c.submittedAt), c.submittedBy].filter(Boolean).join(' · ')]] as [string, string][]) : []),
              ...(c.approvedAt ? ([['Approved', [dateTime(c.approvedAt), c.approvedBy, c.approvalNote].filter(Boolean).join(' · ')]] as [string, string][]) : []),
              ...(c.cancelledAt ? ([['Cancelled', [dateTime(c.cancelledAt), c.cancelledBy].filter(Boolean).join(' · ')]] as [string, string][]) : []),
            ]}
          />
        </Panel>
      ) : null}
    </>
  )
}

function CountLine({ line: l, editable, showsExpected, value, note, error, onValue, onNote }: { line: StockCountLine; editable: boolean; showsExpected: boolean; value: string; note: string; error?: string; onValue: (v: string) => void; onNote: (v: string) => void }) {
  const [noting, setNoting] = useState(Boolean(note))
  const n = valid(value) ? Number(value) : null
  const variance = editable ? (n !== null && l.expectedQty !== null ? n - l.expectedQty : null) : l.variance
  const bad = value.trim() !== '' && !valid(value)
  const step = (d: number) => onValue(String(Math.max(0, (n ?? 0) + d)))
  return (
    <li className={cn('grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center', error && 'bg-critical-50/40')}>
      <div className="min-w-0">
        <div className="font-medium text-ink-800">{l.name || l.medicineCode}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-ink-500">
          <span className="tnum">Batch {l.batchNo}</span>
          <ExpiryChip expiry={l.expiryDate} />
          {l.pack ? <span>{l.pack}</span> : null}
          {l.batchStatus !== 'active' ? <StatusBadge label={l.batchStatus} tone={l.batchStatus === 'recalled' ? 'danger' : 'pending'} /> : null}
        </div>
        {showsExpected ? (
          <div className="tnum mt-1 text-caption text-ink-500">
            Expected {l.expectedQty === null ? '—' : count(l.expectedQty)}
            {l.onHandNow !== null && l.onHandNow !== l.expectedQty ? <span className="text-caution-700"> · on hand now {count(l.onHandNow)}</span> : null}
            {l.reservedNow ? <span> · {count(l.reservedNow)} reserved</span> : null}
          </div>
        ) : null}
        {!editable && l.countedBy ? <div className="text-micro text-ink-400">Counted by {l.countedBy}, {dateTime(l.countedAt)}</div> : null}
        {!editable && l.note ? <div className="text-caption text-ink-600">{l.note}</div> : null}
        {error ? <p className="mt-1 text-caption font-medium text-critical-700" role="alert">{error}</p> : null}
      </div>
      <div className="flex items-center gap-2 sm:justify-end">
        {editable ? (
          <>
            <Button variant="secondary" size="icon" className="size-11 sm:size-9" onClick={() => step(-1)} disabled={!n} aria-label={`One less, ${l.name} batch ${l.batchNo}`}><Minus /></Button>
            <Input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={value}
              onChange={(e) => onValue(e.target.value.replace(/[^\d]/g, ''))}
              onFocus={(e) => e.target.select()}
              aria-label={`Packs counted, ${l.name} batch ${l.batchNo}`}
              aria-invalid={bad}
              placeholder="—"
              className="tnum h-11 w-20 text-center text-title-sm sm:h-9 sm:w-20 sm:text-body"
            />
            <Button variant="secondary" size="icon" className="size-11 sm:size-9" onClick={() => step(1)} aria-label={`One more, ${l.name} batch ${l.batchNo}`}><Plus /></Button>
          </>
        ) : (
          <span className="tnum w-16 text-right text-title-sm font-semibold text-ink-900">{l.countedQty === null ? '—' : count(l.countedQty)}</span>
        )}
        {showsExpected ? <VarianceChip v={variance} /> : null}
      </div>
      {editable ? (
        noting ? (
          <Input value={note} onChange={(e) => onNote(e.target.value)} maxLength={255} placeholder="Note (damaged, found in another rack…)" aria-label={`Note, ${l.name} batch ${l.batchNo}`} className="sm:col-span-2" />
        ) : (
          <button type="button" onClick={() => setNoting(true)} className="justify-self-start text-caption font-medium text-brand-700 hover:underline">Add a note</button>
        )
      ) : null}
    </li>
  )
}

function VarianceChip({ v }: { v: number | null }) {
  if (v === null) return <span className="w-14 text-right text-caption text-ink-300">—</span>
  return <span className={cn('tnum w-14 rounded-chip px-2 py-0.5 text-right text-caption font-semibold', v === 0 ? 'bg-vital-50 text-vital-700' : v > 0 ? 'bg-brand-50 text-brand-700' : 'bg-critical-50 text-critical-700')}>{v === 0 ? '✓' : v > 0 ? `+${v}` : `−${-v}`}</span>
}
