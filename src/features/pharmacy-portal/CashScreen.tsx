'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Banknote, CheckCircle2, HandCoins, Users } from 'lucide-react'
import { DataTable, type Column } from '@/components/data/data-table'
import { EmptyState, ErrorState, PageHeader, Panel, PersonCell, StatusBadge, type Tone } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { ApiError } from '@/lib/api/errors'
import { count, dateTime } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { getCash, listHandins, listRiders, recordHandin, type Handin, type RiderCash } from '@/services/portal/delivery'
import { listStaff } from '@/services/portal/pharmacy'
import type { ListParams } from '@/types'
import { Kpi, KpiStrip, rupee2 } from '../kdc-store/ui'
import { useStoreCaps } from './store-scope'
import { useSessionStore } from '@/store/session.store'

const inr = (paise: number) => rupee2(paise / 100)
const RESULT: Record<Handin['result'], { label: string; tone: Tone }> = { exact: { label: 'Exact', tone: 'success' }, short: { label: 'Short', tone: 'danger' }, excess: { label: 'Excess', tone: 'pending' } }
const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

/**
 * COD cash hand-in: what each rider holds from delivered cash-on-delivery orders, a
 * hand-in against the orders counted (short or excess needs a note), and the history.
 * Amounts are integer paise on the wire.
 */
export function CashScreen() {
  const caps = useStoreCaps()
  const [signal, reload] = useReloader()
  const cash = useResource(getCash, String(signal))
  const [riderId, setRiderId] = useState<number | null | undefined>(undefined)
  const riders = cash.data?.riders ?? []
  // The session has no user id; the name is a good-enough hint (the server refuses receiving your own cash either way).
  const myName = useSessionStore((st) => st.session?.name ?? null)
  const isMe = (r: RiderCash) => Boolean(r.riderStaffId !== null && myName && r.name === myName)
  const selected = riders.find((r) => r.riderStaffId === riderId) ?? riders.find((r) => !isMe(r)) ?? riders[0] ?? null

  // The server pages hand-ins by rider only; a search narrows the page shown (code or rider).
  const fetchHandins = useCallback(async (p: ListParams) => {
    const page = await listHandins({ page: p.page, limit: Math.min(p.pageSize, 100) })
    const q = p.q?.trim().toLowerCase()
    return q ? { ...page, rows: page.rows.filter((h) => h.code.toLowerCase().includes(q) || h.rider.name.toLowerCase().includes(q)) } : page
  }, [])
  const columns: Column<Handin>[] = [
    { key: 'code', header: 'Hand-in', cell: (h) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{h.code}</span>, csv: (h) => h.code },
    { key: 'rider', header: 'Rider', cell: (h) => <PersonCell name={h.rider.name} sub={`${h.orders.length} order${h.orders.length === 1 ? '' : 's'}`} />, csv: (h) => h.rider.name },
    { key: 'expected', header: 'Expected', align: 'right', hideBelow: 'md', cell: (h) => <span className="tnum">{inr(h.expectedPaise)}</span>, csv: (h) => h.expectedPaise / 100 },
    { key: 'received', header: 'Received', align: 'right', cell: (h) => <span className="tnum font-medium">{inr(h.receivedPaise)}</span>, csv: (h) => h.receivedPaise / 100 },
    {
      key: 'result',
      header: 'Difference',
      align: 'right',
      cell: (h) => (
        <span className="inline-flex items-center gap-2">
          {h.differencePaise ? <span className={cn('tnum whitespace-nowrap', h.differencePaise < 0 ? 'text-critical-700' : 'text-caution-700')}>{h.differencePaise > 0 ? '+' : ''}{inr(h.differencePaise)}</span> : null}
          <StatusBadge label={RESULT[h.result].label} tone={RESULT[h.result].tone} />
        </span>
      ),
      csv: (h) => h.differencePaise / 100,
    },
    { key: 'receivedBy', header: 'Received by', hideBelow: 'lg', cell: (h) => h.receivedBy ?? '—', csv: (h) => h.receivedBy ?? '' },
    { key: 'at', header: 'When', hideBelow: 'md', cell: (h) => <span className="tnum whitespace-nowrap">{dateTime(h.at)}</span>, csv: (h) => h.at },
    { key: 'note', header: 'Note', hideBelow: 'xl', cell: (h) => <span className="line-clamp-1 text-ink-500">{h.note ?? '—'}</span>, csv: (h) => h.note ?? '' },
  ]

  return (
    <>
      <PageHeader title="Cash hand-in" description="Cash your riders collected on delivered cash-on-delivery orders. Count it, record what you received, and the orders are settled. Orders delivered by KDC+ delivery agents aren’t listed: the agent holds that cash for KDC+, which settles it with you." />
      {cash.error ? <ErrorState message={cash.error} onRetry={cash.reload} /> : null}
      <KpiStrip cols={3} loading={!cash.data && !cash.error}>
        {cash.data ? (
          <>
            <Kpi label="Cash with riders" value={inr(cash.data.totalExpectedPaise)} icon={Banknote} tone={cash.data.totalExpectedPaise ? 'warn' : 'default'} />
            <Kpi label="Riders holding cash" value={count(riders.length)} icon={Users} />
            <Kpi label="Orders not handed in" value={count(riders.reduce((t, r) => t + r.orders.length, 0))} icon={HandCoins} />
          </>
        ) : null}
      </KpiStrip>
      {cash.data && !riders.length ? (
        <div className="mb-4 rounded-card bg-white shadow-tile">
          <EmptyState title="All cash handed in" body="Cash from delivered cash-on-delivery orders shows here until the rider hands it in." />
        </div>
      ) : null}
      {selected ? (
        <div className="mb-4 grid gap-4 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
          <Panel title="Riders" flush>
            <ul className="divide-y divide-ink-50 pb-2">
              {riders.map((r) => (
                <li key={r.riderStaffId ?? 'outside'}>
                  <button type="button" onClick={() => setRiderId(r.riderStaffId)} aria-pressed={selected.riderStaffId === r.riderStaffId} className={cn('flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors', selected.riderStaffId === r.riderStaffId ? 'bg-brand-50' : 'hover:bg-ink-50')}>
                    <PersonCell name={isMe(r) ? `${r.name} (you)` : r.name} sub={`${r.orders.length} order${r.orders.length === 1 ? '' : 's'}`} />
                    <span className="tnum font-medium text-ink-900">{inr(r.expectedPaise)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
          <HandinForm
            key={`${selected.riderStaffId}:${signal}`}
            rider={selected}
            canApprove={caps.deliveryApprove}
            mine={isMe(selected)}
            myName={myName}
            onDone={() => {
              setRiderId(undefined)
              reload()
            }}
          />
        </div>
      ) : null}
      <h2 className="mt-6 mb-2 font-display text-[15px] font-bold text-ink-900">History</h2>
      <DataTable fetcher={fetchHandins} columns={columns} rowKey={(h) => h.code} reloadSignal={signal} exportName="kdc-cash-handins" emptyTitle="No hand-ins yet" emptyBody="Recorded hand-ins appear here." searchPlaceholder="Search hand-in or rider" />
    </>
  )
}

/** Staff who can hand in cash no rider account collected: the delivery riders, else everyone active on the team (you can't receive from yourself). */
async function handinStaff(myName: string | null): Promise<{ id: number; name: string }[]> {
  const usable = (ps: { id: number; name: string }[]) => ps.filter((p) => Number.isFinite(p.id) && p.name !== myName)
  // Stores that use outside riders often have no delivery staff: an empty rider list falls back to the team, like an error does.
  const riders = usable(await listRiders().then((rs) => rs.map((r) => ({ id: r.staffId, name: r.name }))).catch(() => []))
  if (riders.length) return riders
  return usable(await listStaff().then((ss) => ss.filter((s) => s.status === 'active').map((s) => ({ id: Number(s.id), name: s.name }))).catch(() => []))
}

function HandinForm({ rider, canApprove, mine, myName, onDone }: { rider: RiderCash; canApprove: boolean; mine: boolean; myName: string | null; onDone: () => void }) {
  const outside = rider.riderStaffId === null
  const [people, setPeople] = useState<{ id: number; name: string }[] | null>(null)
  const [bringer, setBringer] = useState('')
  useEffect(() => {
    if (!outside || !canApprove) return
    let live = true
    handinStaff(myName).then((p) => live && setPeople(p), () => live && setPeople([]))
    return () => { live = false }
  }, [outside, canApprove, myName])
  const [picked, setPicked] = useState<Set<string>>(() => new Set(rider.orders.map((o) => o.code)))
  const expected = useMemo(() => rider.orders.filter((o) => picked.has(o.code)).reduce((t, o) => t + o.amountPaise, 0), [rider, picked])
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [key, setKey] = useState(newKey)
  const received = amount.trim() === '' ? null : Math.round(Number(amount) * 100)
  const diff = received === null || Number.isNaN(received) ? null : received - expected
  const all = picked.size === rider.orders.length

  const toggle = (code: string) => {
    setPicked((s) => {
      const n = new Set(s)
      if (n.has(code)) n.delete(code)
      else n.add(code)
      return n
    })
    setKey(newKey())
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!picked.size) errs.orderCodes = 'Pick at least one order.'
    if (received === null || Number.isNaN(received) || received < 0) errs.amountReceived = 'Enter the cash you counted.'
    if (diff && note.trim().length < 3) errs.note = 'Explain the difference (at least 3 characters).'
    if (outside && !bringer) errs.riderStaffId = 'Pick who is handing this cash in.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      await act(() => recordHandin({ riderStaffId: outside ? Number(bringer) : rider.riderStaffId!, orderCodes: [...picked], amountReceived: received!, note }, key), (h) => `Cash received: ${inr(h.receivedPaise)} (${h.code})`)
      onDone()
    } catch (err) {
      if (err instanceof ApiError) setErrors(Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k, v[0]])))
      setBusy(false)
    }
  }

  const tone = diff === null ? null : diff === 0 ? 'exact' : diff < 0 ? 'short' : 'excess'
  return (
    <Panel title={outside ? 'Cash from outside riders' : `${rider.name}’s cash`} description={outside ? 'KDC+ marked these cash-on-delivery orders delivered with an outside rider. Record who on your team is handing the cash in.' : 'Untick orders the rider isn’t handing in now.'}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="rounded-tile ring-1 ring-ink-100">
          <label className="flex items-center gap-3 border-b border-ink-50 px-3 py-2 text-caption font-medium text-ink-500">
            <Checkbox checked={all ? true : picked.size ? 'indeterminate' : false} onCheckedChange={() => { setPicked(all ? new Set() : new Set(rider.orders.map((o) => o.code))); setKey(newKey()) }} aria-label="All orders" />
            <span className="flex-1">Order</span>
            <span className="hidden sm:block">Delivered</span>
            <span className="w-24 text-right">Cash</span>
          </label>
          <ul className="scrollbar-thin max-h-72 divide-y divide-ink-50 overflow-y-auto">
            {rider.orders.map((o) => (
              <li key={o.code}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-ink-50">
                  <Checkbox checked={picked.has(o.code)} onCheckedChange={() => toggle(o.code)} aria-label={`Order ${o.code}`} />
                  <span className="tnum flex-1 text-body-sm font-medium text-ink-800">{o.code}</span>
                  <span className="tnum hidden text-caption text-ink-400 sm:block">{dateTime(o.deliveredAt)}</span>
                  <span className="tnum w-24 text-right text-body-sm text-ink-800">{inr(o.amountPaise)}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between border-t border-ink-100 px-3 py-2 text-body-sm">
            <span className="text-ink-500">{picked.size} of {rider.orders.length} selected · expected</span>
            <span className="tnum font-display text-[17px] font-bold text-ink-900">{inr(expected)}</span>
          </div>
        </div>
        {errors.orderCodes ? <p className="text-caption text-critical-700">{errors.orderCodes}</p> : null}
        {mine && !errors.riderStaffId ? <p className="rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700">This is cash you collected. Someone else on the team must count it and record the hand-in.</p> : null}
        {outside && canApprove ? (
          <div>
            <Label htmlFor="cash-bringer">Handed in by <span className="text-critical-600">*</span></Label>
            <Select id="cash-bringer" value={bringer} onValueChange={(v) => { setBringer(v); setKey(newKey()) }} options={(people ?? []).map((p) => ({ value: String(p.id), label: p.name }))} placeholder={people === null ? 'Loading staff…' : people.length ? 'Choose a staff member' : 'No other staff to choose'} invalid={Boolean(errors.riderStaffId)} disabled={!people?.length} className="h-11" />
          </div>
        ) : null}
        {errors.riderStaffId ? <p className="rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">{errors.riderStaffId}</p> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="cash-amount">Cash received (₹) <span className="text-critical-600">*</span></Label>
            <Input id="cash-amount" type="number" inputMode="decimal" min={0} step="0.01" value={amount} onChange={(e) => { setAmount(e.target.value); setKey(newKey()) }} placeholder={(expected / 100).toFixed(2)} className="tnum h-11 text-body" aria-invalid={Boolean(errors.amountReceived)} disabled={!canApprove} />
            {errors.amountReceived ? <p className="mt-1 text-caption text-critical-700">{errors.amountReceived}</p> : null}
          </div>
          <div className={cn('flex flex-col justify-center rounded-tile px-4 py-2', tone === 'exact' ? 'bg-vital-50 text-vital-700' : tone === 'short' ? 'bg-critical-50 text-critical-700' : tone === 'excess' ? 'bg-caution-50 text-caution-700' : 'bg-ink-50 text-ink-500')} role="status" aria-live="polite">
            <span className="text-caption font-medium">{tone === 'exact' ? 'Matches' : tone === 'short' ? 'Short by' : tone === 'excess' ? 'Excess of' : 'Difference'}</span>
            <span className="tnum font-display text-[20px] leading-7 font-bold">{diff === null ? '—' : tone === 'exact' ? <CheckCircle2 className="size-6" aria-label="Exact" /> : inr(Math.abs(diff))}</span>
          </div>
        </div>
        <div>
          <Label htmlFor="cash-note">Note{diff ? <span className="text-critical-600"> *</span> : ' (optional)'}</Label>
          <Textarea id="cash-note" value={note} onChange={(e) => { setNote(e.target.value.slice(0, 255)); setKey(newKey()) }} placeholder={diff ? 'Why is it short or over?' : undefined} aria-invalid={Boolean(errors.note)} disabled={!canApprove} />
          {errors.note ? <p className="mt-1 text-caption text-critical-700">{errors.note}</p> : null}
        </div>
        <div className="flex justify-end">
          {canApprove ? (
            <Button type="submit" size="lg" disabled={busy || !picked.size || mine}><HandCoins />{busy ? 'Recording…' : 'Record hand-in'}</Button>
          ) : (
            <p className="text-caption text-ink-500">Only someone who can approve cash hand-ins records them.</p>
          )}
        </div>
      </form>
    </Panel>
  )
}
