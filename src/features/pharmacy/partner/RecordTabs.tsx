'use client'
import { useCallback, useState } from 'react'
import { Bot, Building2, Download, PackageX, UserRound } from 'lucide-react'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { ErrorState } from '@/components/data/primitives'
import { SimpleTable, type SimpleColumn } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { saveBlob } from '@/lib/api/http'
import { count, date, dateTime, toDateInput } from '@/lib/format'
import { fire } from '@/lib/task'
import { cn } from '@/lib/utils'
import { listPharmacyStaff } from '@/services/pharmacy.service'
import { getAvailability, getRegister, listActivity, registerCsv, type ActivityRow, type RegisterRow, type RegisterSchedule, type UnavailableMedicine } from '@/services/pharmacy-partner.service'
import type { ListParams } from '@/types'
import { Card } from './SettingsTab'

/* ---------------------------------------------------------------- availability */

const availabilityColumns: SimpleColumn<UnavailableMedicine>[] = [
  { key: 'name', header: 'Medicine', cell: (m) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{m.name}</div><div className="tnum text-caption text-ink-400">{m.medicineCode}</div></div> },
  { key: 'pack', header: 'Pack', hideBelow: 'sm', cell: (m) => <span className="text-ink-500">{m.pack ?? '—'}</span> },
  { key: 'since', header: 'Unavailable since', align: 'right', cell: (m) => <span className="tnum whitespace-nowrap">{m.since ? dateTime(m.since) : '—'}</span> },
]

/** Admin → partner → Availability: what the pharmacy marked unavailable (not sold or reserved there). */
export function AvailabilityTab({ code }: { code: string }) {
  const fetcher = useCallback(() => getAvailability(code), [code])
  const res = useResource(fetcher, code)
  return (
    <Card title="Unavailable medicines" description={res.data ? (res.data.length ? `${count(res.data.length)} marked unavailable by the pharmacy` : 'Everything it stocks is available') : undefined}>
      <p className="mb-2 text-caption text-ink-500">The pharmacy marks these in its portal. Their stock there isn’t counted in the platform stock, and assigning an order with one of them to this pharmacy is refused (short stock). Orders already reserved aren’t affected.</p>
      <div className="-mx-4">
        <SimpleTable rows={res.data} columns={availabilityColumns} rowKey={(m) => m.medicineCode} loading={res.loading} error={res.error} onRetry={res.reload} emptyTitle="Nothing marked unavailable" emptyBody="Medicines the pharmacy can’t supply for now appear here." />
      </div>
      {res.data && !res.data.length ? null : <p className="mt-2 flex items-center gap-1.5 text-caption text-ink-400"><PackageX className="size-3.5" />Only the pharmacy can mark a medicine available again.</p>}
    </Card>
  )
}

/* ---------------------------------------------------------------- registers */

const today = () => toDateInput(new Date().toISOString())
const daysAgo = (n: number) => toDateInput(new Date(Date.now() - n * 864e5).toISOString())

const registerColumns: SimpleColumn<RegisterRow>[] = [
  { key: 'date', header: 'Date', cell: (r) => <span className="tnum whitespace-nowrap">{date(r.date)}</span> },
  { key: 'invoice', header: 'Invoice / order', cell: (r) => <div className="tnum"><div className="whitespace-nowrap text-ink-800">{r.invoiceNo ?? '—'}</div><div className="text-caption whitespace-nowrap text-ink-400">{r.orderCode}</div></div> },
  { key: 'patient', header: 'Patient', cell: (r) => <div className="min-w-0 max-w-[14rem]"><div className="truncate text-ink-800">{r.patient.name}</div>{r.patient.address ? <div className="truncate text-caption text-ink-400">{r.patient.address}</div> : null}</div> },
  { key: 'prescriber', header: 'Prescriber', hideBelow: 'md', cell: (r) => <div className="min-w-0"><div className="truncate">{r.prescriber.name ?? '—'}</div><div className="tnum text-caption text-ink-400">{[r.prescriber.regNo, r.rxDate ? `Rx ${date(r.rxDate)}` : null].filter(Boolean).join(' · ')}</div></div> },
  { key: 'drug', header: 'Drug', cell: (r) => <div className="min-w-0 max-w-[14rem]"><div className="truncate font-medium text-ink-800">{r.drug.name}</div><div className="tnum text-caption text-ink-400">{r.drug.code} · Sch. {r.drug.schedule}</div></div> },
  { key: 'qty', header: 'Qty', align: 'right', cell: (r) => <span className="tnum">{r.quantity}</span> },
  { key: 'batch', header: 'Batch', hideBelow: 'lg', cell: (r) => <div className="tnum"><div>{r.batchNo ?? '—'}</div><div className="text-caption text-ink-400">{r.expiryDate ? `exp. ${date(r.expiryDate)}` : ''}</div></div> },
  { key: 'by', header: 'Dispensed by', hideBelow: 'lg', cell: (r) => <div className="min-w-0"><div className="truncate">{r.dispensedBy.name ?? '—'}</div><div className="tnum text-caption text-ink-400">{r.dispensedBy.regNo ?? ''}</div></div> },
]

/** Admin → partner → Registers: the Schedule H1 / X registers (one row per batch dispensed, by delivery date), with CSV export. */
export function RegistersTab({ code }: { code: string }) {
  const [schedule, setSchedule] = useState<RegisterSchedule>('H1')
  const [from, setFrom] = useState(daysAgo(30))
  const [to, setTo] = useState(today())
  const bad = !from || !to || from > to ? 'The start must be on or before the end.' : (new Date(to).getTime() - new Date(from).getTime()) / 864e5 > 366 ? 'At most 366 days.' : null
  const fetcher = useCallback(() => (bad ? Promise.resolve(null) : getRegister(code, { schedule, from, to })), [code, schedule, from, to, bad])
  const res = useResource(fetcher, `${code}:${schedule}:${from}:${to}`)
  const exportCsv = () => fire(async () => {
    const f = await registerCsv(code, { schedule, from, to })
    saveBlob(f.blob, f.name ?? `register-${schedule}-${code}-${from}-${to}.csv`)
  }, 'Register downloaded')
  return (
    <Card
      title={`Schedule ${schedule} register`}
      description={res.data ? `${count(res.data.total)} entr${res.data.total === 1 ? 'y' : 'ies'}, ${date(res.data.from)} – ${date(res.data.to)}` : 'By delivery date'}
      actions={<Button size="sm" variant="secondary" onClick={() => void exportCsv()} disabled={Boolean(bad) || !res.data?.total}><Download />Export CSV</Button>}
    >
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div role="group" aria-label="Schedule" className="inline-flex rounded-chip bg-white p-0.5 ring-1 ring-ink-100 ring-inset">
          {(['H1', 'X'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={schedule === k} onClick={() => setSchedule(k)} className={cn('h-8 rounded-[6px] px-3 text-caption font-medium', schedule === k ? 'bg-brand-600 text-white' : 'text-ink-600 hover:bg-ink-50')}>Schedule {k}</button>
          ))}
        </div>
        <div>
          <Label htmlFor="reg-from">From</Label>
          <Input id="reg-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="tnum h-9 w-40" />
        </div>
        <div>
          <Label htmlFor="reg-to">To</Label>
          <Input id="reg-to" type="date" value={to} max={today()} onChange={(e) => setTo(e.target.value)} className="tnum h-9 w-40" />
        </div>
      </div>
      {bad ? <p className="mb-2 text-caption text-critical-700">{bad}</p> : null}
      <div className="-mx-4 overflow-x-auto">
        {res.error ? <ErrorState message={res.error} onRetry={res.reload} /> : <SimpleTable rows={res.data?.rows ?? (bad ? [] : null)} columns={registerColumns} rowKey={(r) => `${r.orderCode}:${r.drug.code}:${r.batchNo ?? ''}`} loading={res.loading} emptyTitle={`No Schedule ${schedule} medicines dispensed`} emptyBody="Delivered orders with these medicines in the date range appear here." />}
      </div>
    </Card>
  )
}

/* ---------------------------------------------------------------- activity */

const AREAS = [
  { value: 'pharmacy_order.', label: 'Orders' },
  { value: 'inventory.', label: 'Stock' },
  { value: 'pharmacy_settings.', label: 'Store settings' },
  { value: 'pharmacy_change.', label: 'Change requests' },
  { value: 'pharmacy_document.', label: 'Compliance documents' },
  { value: 'catalogue.', label: 'Catalogue' },
  { value: 'pharmacy_cash.', label: 'Cash hand-ins' },
  { value: 'purchase_order.', label: 'Purchase orders' },
  { value: 'pharmacy.', label: 'Partner record' },
  { value: 'auth.', label: 'Sign-ins' },
]

const ACTOR_ICON = { staff: UserRound, kdc: Building2, agent: UserRound, system: Bot, patient: UserRound } as Record<string, React.ComponentType<{ className?: string }>>

const changeText = (c: Record<string, unknown> | null) => {
  if (!c) return ''
  const parts = Object.entries(c)
    .filter(([k]) => !['pharmacyId', 'pharmacyCode'].includes(k))
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
  return parts.join(' · ')
}

const activityColumns: Column<ActivityRow>[] = [
  { key: 'at', header: 'When', cell: (r) => <span className="tnum whitespace-nowrap">{dateTime(r.at)}</span>, csv: (r) => r.at },
  {
    key: 'actor',
    header: 'Who',
    cell: (r) => {
      const Icon = ACTOR_ICON[r.actor.kind] ?? UserRound
      const name = r.actor.name ?? (r.actor.kind === 'system' ? 'KDC+ (automatic)' : r.actor.kind === 'kdc' ? 'KDC+' : '—')
      return (
        <span className="flex min-w-0 items-center gap-2">
          <span className={cn('grid size-6 shrink-0 place-items-center rounded-full', r.actor.kind === 'staff' ? 'bg-brand-50 text-brand-600' : r.actor.kind === 'system' ? 'bg-ink-50 text-ink-400' : 'bg-gold-50 text-gold-700')}><Icon className="size-3.5" /></span>
          <span className="min-w-0"><span className="block truncate text-ink-800">{name}</span><span className="block text-caption text-ink-400">{r.actor.kind === 'staff' ? 'Pharmacy staff' : r.actor.kind === 'kdc' ? 'KDC+ operations' : r.actor.kind === 'agent' ? 'KDC+ agent' : r.actor.kind === 'system' ? 'Automatic' : r.actor.kind}</span></span>
        </span>
      )
    },
    csv: (r) => `${r.actor.name ?? r.actor.kind} (${r.actor.kind})`,
  },
  { key: 'label', header: 'What', cell: (r) => <div className="min-w-0 max-w-[22rem]"><div className="text-ink-800">{r.label}</div>{r.changes ? <div className="truncate text-caption text-ink-400" title={changeText(r.changes)}>{changeText(r.changes)}</div> : null}</div>, csv: (r) => r.label },
  { key: 'entity', header: 'Record', hideBelow: 'md', cell: (r) => (r.entity.type ? <span className="tnum text-caption text-ink-500">{r.entity.type.replace(/_/g, ' ')}{r.entity.id ? ` ${r.entity.id}` : ''}</span> : <span className="text-ink-300">—</span>), csv: (r) => `${r.entity.type ?? ''} ${r.entity.id ?? ''}`.trim() },
  { key: 'action', header: 'Action', csvOnly: true, cell: () => null, csv: (r) => r.action },
]

/** Admin → partner → Activity: the pharmacy's audit log (its staff, KDC+, agents and automatic jobs). */
export function ActivityTab({ code }: { code: string }) {
  const fetchStaff = useCallback(() => listPharmacyStaff(code), [code])
  const staff = useResource(fetchStaff, code)
  const filters: FilterDef[] = [
    { key: 'area', label: 'Areas', options: AREAS },
    { key: 'actor', label: 'People', options: (staff.data ?? []).filter((s) => s.id).map((s) => ({ value: String(s.id), label: s.name })) },
    { key: 'from', label: 'From', type: 'date', options: [], advanced: true },
    { key: 'to', label: 'To', type: 'date', options: [], advanced: true },
  ]
  // The server filters by area, person and dates; the search box narrows the loaded page.
  const fetcher = useCallback(async (p: ListParams) => {
    const page = await listActivity(code, { action: p.filters?.area, actor: p.filters?.actor ? Number(p.filters.actor) : undefined, from: p.filters?.from, to: p.filters?.to, page: p.page, limit: p.pageSize })
    const q = p.q?.trim().toLowerCase()
    return q ? { ...page, rows: page.rows.filter((r) => `${r.label} ${r.action} ${r.actor.name ?? ''} ${r.entity.id ?? ''}`.toLowerCase().includes(q)) } : page
  }, [code])
  return (
    <div className="-mx-5">
      <DataTable fetcher={fetcher} columns={activityColumns} rowKey={(r) => String(r.id)} filters={filters} searchPlaceholder="Search this page" exportName={`kdc-${code}-activity`} emptyTitle="No activity" emptyBody="Changes by the pharmacy’s staff, KDC+ and automatic jobs appear here." pageSize={25} />
    </div>
  )
}
