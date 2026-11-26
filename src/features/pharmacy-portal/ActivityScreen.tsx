'use client'
import Link from 'next/link'
import { useCallback, useMemo, useState } from 'react'
import { Bot, Building2, ChevronLeft, ChevronRight, FilterX, Truck, UserRound } from 'lucide-react'
import { EmptyState, ErrorState, PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { count, date, dayMonth, time } from '@/lib/format'
import { cn } from '@/lib/utils'
import { listActivity, type ActivityRow } from '@/services/portal/compliance'
import { listStaff } from '@/services/portal/pharmacy'
import { useUrlSync } from '../kdc-store/ui'
import { todayIso, useCan } from './settings/shared'

const PAGE = 50

/** The area filter: action prefixes (the server matches `prefix.`). */
const AREAS = [
  { value: '', label: 'Everything' },
  { value: 'pharmacy_order.', label: 'Orders' },
  { value: 'inventory.', label: 'Stock' },
  { value: 'purchase_order.', label: 'Purchase orders' },
  { value: 'supplier.', label: 'Suppliers' },
  { value: 'pharmacy_cash.', label: 'Cash hand-ins' },
  { value: 'pharmacy_invoice.', label: 'Invoices' },
  { value: 'catalogue.', label: 'Medicine availability' },
  { value: 'pharmacy_settings.', label: 'Store settings' },
  { value: 'pharmacy_change.', label: 'Change requests' },
  { value: 'pharmacy_document.', label: 'Compliance documents' },
  { value: 'pharmacy.', label: 'Store (KDC+)' },
  { value: 'pharmacy_staff.', label: 'Staff and access' },
  { value: 'auth.', label: 'Sign-ins' },
]

const ACTOR_ICON = { staff: UserRound, kdc: Building2, agent: Truck, system: Bot, patient: UserRound }
const ACTOR_TONE = { staff: 'bg-brand-50 text-brand-700', kdc: 'bg-gold-100 text-gold-700', agent: 'bg-vital-50 text-vital-700', system: 'bg-ink-50 text-ink-500', patient: 'bg-ink-50 text-ink-600' }

const actorName = (a: ActivityRow['actor']) => a.name ?? (a.kind === 'kdc' ? 'KDC+' : a.kind === 'system' ? 'KDC+ (automatic)' : a.kind === 'patient' ? 'Patient' : 'Someone')

/** Where a row's record opens in the portal, when it has a page. */
function recordLink(e: ActivityRow['entity']): { href: string | null; text: string } | null {
  if (!e?.type) return null
  const id = e.id ?? ''
  const t = e.type
  if (t === 'pharmacy_order' || t === 'order') return { href: `/pharmacy-portal/orders/${encodeURIComponent(id)}`, text: `Order ${id}` }
  if (t === 'goods_receipt' || t === 'receipt') return { href: `/pharmacy-portal/receipts/${encodeURIComponent(id)}`, text: `Receipt ${id}` }
  if (t === 'medicine') return { href: `/pharmacy-portal/inventory/${encodeURIComponent(id)}`, text: `Medicine ${id}` }
  if (t === 'pharmacy_document') return { href: '/pharmacy-portal/compliance', text: `Document #${id}` }
  if (t === 'pharmacy_change_request') return { href: '/pharmacy-portal/settings', text: `Change request #${id}` }
  if (t === 'pharmacy') return { href: '/pharmacy-portal/settings', text: 'Store' }
  if (t === 'user_session') return null
  return { href: null, text: `${t.replace(/_/g, ' ')}${id ? ` ${id}` : ''}` }
}

/** A short readable summary of the change, when it carries simple fields. */
function changeText(c: ActivityRow['changes']): string | null {
  if (!c || typeof c !== 'object') return null
  const skip = new Set(['pharmacyId', 'pharmacyCode', 'id', 'by', 'actor'])
  const parts: string[] = []
  for (const [k, v] of Object.entries(c)) {
    if (skip.has(k) || v === null || v === undefined || typeof v === 'object') continue
    const key = k.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').toLowerCase()
    parts.push(`${key}: ${String(v).slice(0, 60)}`)
    if (parts.length >= 3) break
  }
  return parts.length ? parts.join(' · ') : null
}

/** Who did what in the store's portal (audit.view), KDC+ and automatic actions included. */
export function ActivityScreen({ initial }: { initial: { actor?: string; action?: string; from?: string; to?: string; page?: number } }) {
  const can = useCan()
  const sync = useUrlSync()
  const [actor, setActor] = useState(initial.actor ?? '')
  const [action, setAction] = useState(initial.action ?? '')
  const [from, setFrom] = useState(initial.from ?? '')
  const [to, setTo] = useState(initial.to ?? '')
  const [page, setPage] = useState(initial.page ?? 1)
  const set = (k: 'actor' | 'action' | 'from' | 'to', v: string) => {
    ;({ actor: setActor, action: setAction, from: setFrom, to: setTo })[k](v)
    setPage(1)
    sync({ [k]: v, page: null })
  }
  const goto = (p: number) => {
    setPage(p)
    sync({ page: p })
  }

  // The person filter lists the team (staff.view); without it, the filter isn't offered.
  const fetchStaff = useCallback(() => (can('staff.view') ? listStaff() : Promise.resolve([])), [can])
  const staff = useResource(fetchStaff)
  const people = useMemo(() => [{ value: '', label: 'Everyone' }, ...(staff.data ?? []).map((s) => ({ value: s.id, label: s.name }))], [staff.data])

  const fetch = useCallback(() => listActivity({ actor: actor || undefined, action: action || undefined, from: from || undefined, to: to || undefined, page, limit: PAGE }), [actor, action, from, to, page])
  const res = useResource(fetch, `${actor}|${action}|${from}|${to}|${page}`, { keepOnError: false })
  const data = res.data
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1
  const filtered = Boolean(actor || action || from || to)

  // Group rows by day for reading.
  const groups = useMemo(() => {
    const out: { day: string; rows: ActivityRow[] }[] = []
    for (const r of data?.rows ?? []) {
      const day = date(r.at)
      if (out.at(-1)?.day !== day) out.push({ day, rows: [] })
      out.at(-1)!.rows.push(r)
    }
    return out
  }, [data])

  return (
    <>
      <PageHeader title="Activity log" description="Who did what in your store: your team, KDC+ operations, delivery agents and automatic actions. Times in India time." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        {staff.data?.length ? (
          <div className="w-48">
            <Label htmlFor="act-person">Person</Label>
            <Select id="act-person" value={actor} onValueChange={(v) => set('actor', v)} options={people} />
          </div>
        ) : null}
        <div className="w-52">
          <Label htmlFor="act-area">Area</Label>
          <Select id="act-area" value={action} onValueChange={(v) => set('action', v)} options={AREAS} />
        </div>
        <div>
          <Label htmlFor="act-from">From</Label>
          <Input id="act-from" type="date" value={from} max={to || todayIso()} onChange={(e) => set('from', e.target.value)} className="tnum w-40" />
        </div>
        <div>
          <Label htmlFor="act-to">To</Label>
          <Input id="act-to" type="date" value={to} min={from || undefined} max={todayIso()} onChange={(e) => set('to', e.target.value)} className="tnum w-40" />
        </div>
        {filtered ? (
          <Button variant="ghost" onClick={() => (setActor(''), setAction(''), setFrom(''), setTo(''), setPage(1), sync({ actor: null, action: null, from: null, to: null, page: null }))}>
            <FilterX />
            Clear filters
          </Button>
        ) : null}
        {data ? <span className="tnum ml-auto text-caption text-ink-400">{count(data.total)} entr{data.total === 1 ? 'y' : 'ies'}</span> : null}
      </div>
      <Panel flush>
        {res.error ? (
          <ErrorState message={res.error} onRetry={res.reload} />
        ) : !data ? (
          <div className="space-y-2 p-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
        ) : !data.rows.length ? (
          <EmptyState title={filtered ? 'Nothing matches these filters' : 'No activity yet'} body={filtered ? 'Try another person, area or date range.' : 'Actions in the portal appear here.'} />
        ) : (
          <div className={cn(res.loading && 'opacity-60 transition-opacity')}>
            {groups.map((g) => (
              <section key={g.day}>
                <h2 className="sticky top-14 z-10 border-b border-ink-50 bg-ink-50/80 px-5 py-1.5 text-micro font-semibold tracking-wide text-ink-500 uppercase backdrop-blur">{g.day}</h2>
                <ol className="divide-y divide-ink-50">
                  {g.rows.map((r) => {
                    const Icon = ACTOR_ICON[r.actor.kind] ?? UserRound
                    const rec = recordLink(r.entity)
                    const detail = changeText(r.changes)
                    return (
                      <li key={r.id} className="grid grid-cols-[auto_1fr] gap-x-3 px-5 py-2.5 sm:grid-cols-[72px_auto_1fr_auto] sm:items-center">
                        <time dateTime={r.at} className="tnum hidden text-caption text-ink-400 sm:block" title={`${dayMonth(r.at)} ${time(r.at)}`}>{time(r.at)}</time>
                        <span className={cn('grid size-8 place-items-center rounded-full', ACTOR_TONE[r.actor.kind] ?? ACTOR_TONE.staff)} title={r.actor.kind}>
                          <Icon className="size-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-body-sm text-ink-800">
                            <span className="font-semibold">{actorName(r.actor)}</span> <span className="text-ink-300">·</span> {r.label}
                          </p>
                          <p className="truncate text-caption text-ink-400">
                            <span className="tnum sm:hidden">{time(r.at)} · </span>
                            {detail ?? <span className="font-mono text-micro">{r.action}</span>}
                          </p>
                        </div>
                        {rec ? (
                          <div className="col-start-2 mt-1 sm:col-start-auto sm:mt-0 sm:text-right">
                            {rec.href ? <Link href={rec.href} className="tnum text-caption font-medium text-brand-700 hover:underline">{rec.text}</Link> : <span className="tnum text-caption text-ink-400 capitalize">{rec.text}</span>}
                          </div>
                        ) : null}
                      </li>
                    )
                  })}
                </ol>
              </section>
            ))}
          </div>
        )}
        {data && data.total > PAGE ? (
          <div className="flex items-center justify-between gap-2 border-t border-ink-50 px-5 py-2.5">
            <span className="tnum text-caption text-ink-400">Page {page} of {pages}</span>
            <div className="flex gap-1">
              <Button variant="secondary" size="sm" onClick={() => goto(page - 1)} disabled={page <= 1 || res.loading}><ChevronLeft />Newer</Button>
              <Button variant="secondary" size="sm" onClick={() => goto(page + 1)} disabled={page >= pages || res.loading}>Older<ChevronRight /></Button>
            </div>
          </div>
        ) : null}
      </Panel>
    </>
  )
}
