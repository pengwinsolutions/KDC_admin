'use client'
import Link from 'next/link'
import { ServerCrash } from 'lucide-react'
import type { Column, FilterDef } from '@/components/data/data-table'
import { StatusBadge, type Tone } from '@/components/data/primitives'
import { count, date, dateTime, humanize, rupee } from '@/lib/format'
import { cn } from '@/lib/utils'
import { MOVEMENT_LABEL, MOVEMENT_TYPES, daysLeft, tierOf, type ExpiryTier, type InventoryRow, type Movement, type StockStatus } from '@/services/portal/inventory'

/** Expired red, ≤30 days amber-orange, ≤90 days blue, later green. Always a word with the colour. */
export const TIER_TONE: Record<ExpiryTier, Tone> = { expired: 'danger', '30': 'pending', '90': 'info', later: 'success' }

export function ExpiryChip({ expiry, tier, withDate = true }: { expiry: string | null; tier?: ExpiryTier | null; withDate?: boolean }) {
  const t = tier ?? tierOf(expiry)
  if (!expiry || !t) return <span className="text-ink-300">—</span>
  const d = daysLeft(expiry)
  const when = t === 'expired' ? 'Expired' : d === 0 ? 'Expires today' : t === 'later' ? 'OK' : `${d} days left`
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {withDate ? <span className="tnum whitespace-nowrap">{date(expiry)}</span> : null}
      <StatusBadge label={when} tone={TIER_TONE[t]} />
    </span>
  )
}

/** Nearest expiry as one element: the date, plus a badge toned by risk only when it is close (≤ near-expiry window) or past. */
export function NearestExpiry({ expiry, tier }: { expiry: string | null; tier?: ExpiryTier | null }) {
  const t = tier ?? tierOf(expiry)
  if (!expiry || !t) return <span className="text-ink-300">—</span>
  if (t === 'later') return <span className="tnum whitespace-nowrap text-ink-600">{date(expiry)}</span>
  const d = daysLeft(expiry)
  return <StatusBadge label={t === 'expired' ? `Expired ${date(expiry)}` : `${date(expiry)} · ${d === 0 ? 'today' : `${d} d`}`} tone={TIER_TONE[t]} />
}

const STATUS_BADGE: Record<StockStatus, { label: string; tone: Tone } | null> = { out: { label: 'Out', tone: 'danger' }, low: { label: 'Low', tone: 'pending' }, expiring: { label: 'Expiring', tone: 'info' }, ok: null }

/** One combined stock state (Out / Low / Expiring / OK); OK is quiet text so the problems stand out. */
export function StockFlags({ row }: { row: InventoryRow }) {
  const b = STATUS_BADGE[row.status]
  if (!b) return <span className="text-caption text-ink-400">OK</span>
  return <StatusBadge label={row.status === 'expiring' && row.hasExpired ? 'Has expired' : b.label} tone={row.status === 'expiring' && row.hasExpired ? 'danger' : b.tone} />
}

/** Days of stock left at the last 30 days' sales rate; ≤ 7 red, ≤ 14 amber. */
export function DaysOfCover({ row }: { row: InventoryRow }) {
  if (row.daysOfCover === null) return <span className="text-ink-300" title="No sales in the last 30 days">—</span>
  const d = row.daysOfCover
  return (
    <span className={cn('tnum', d <= 7 ? 'font-medium text-critical-700' : d <= 14 ? 'font-medium text-caution-700' : 'text-ink-700')} title={`${row.avgDailySales ?? 0} packs a day over the last 30 days`}>
      {d > 365 ? '365+' : count(d)} d
    </span>
  )
}

export const inventoryFilters: FilterDef[] = [
  { key: 'stock', label: 'Stock levels', options: [{ value: 'low', label: 'Low stock' }, { value: 'out', label: 'Out of stock' }, { value: 'ok', label: 'In stock' }] },
  { key: 'expiry', label: 'Expiry', options: [{ value: 'expired', label: 'Expired' }, { value: '30', label: 'Expiring ≤ 30 days' }, { value: '90', label: 'Expiring ≤ 90 days' }] },
]

export const movementFilters: FilterDef[] = [{ key: 'type', label: 'Movement types', options: MOVEMENT_TYPES.map((t) => ({ value: t, label: MOVEMENT_LABEL[t] })) }]

/**
 * The stock list's columns. Value is at batch MRP; the cost line shows only when the
 * server sent it (owner ⇔ pharmacy.approve). `compact` (a side sheet): reserved, days of
 * cover and the reorder level go to the CSV only.
 */
export function inventoryColumns(href?: (r: InventoryRow) => string, compact = false): Column<InventoryRow>[] {
  const cols: Column<InventoryRow>[] = [
    {
      key: 'name',
      header: 'Medicine',
      sortable: true,
      cell: (r) => (
        <div className="min-w-0 max-w-[250px]">
          {href ? <Link href={href(r)} className="block truncate font-medium text-brand-700 hover:underline" title={r.name} onClick={(e) => e.stopPropagation()}>{r.name}</Link> : <div className="truncate font-medium text-ink-800" title={r.name}>{r.name}</div>}
          <div className="truncate text-caption text-ink-400">{[r.strength, r.pack, r.category].filter(Boolean).join(' · ')}</div>
        </div>
      ),
      csv: (r) => r.name,
    },
    { key: 'code', header: 'Code', csvOnly: true, cell: () => null, csv: (r) => r.medicineCode },
    { key: 'category', header: 'Category', csvOnly: true, cell: () => null, csv: (r) => r.category ?? '' },
    { key: 'onHand', header: 'On hand', align: 'right', sortable: true, hideBelow: 'md', cell: (r) => count(r.onHand), csv: (r) => r.onHand },
    { key: 'reserved', header: 'Reserved', align: 'right', hideBelow: 'xl', cell: (r) => (r.reserved ? count(r.reserved) : <span className="text-ink-300">0</span>), csv: (r) => r.reserved },
    { key: 'available', header: 'Available', align: 'right', sortable: true, cell: (r) => <span className={cn('font-medium', r.available <= 0 ? 'text-critical-700' : 'text-ink-800')}>{count(r.available)}</span>, csv: (r) => r.available },
    { key: 'daysOfCover', header: 'Days of cover', align: 'right', sortable: true, hideBelow: 'md', cell: (r) => <DaysOfCover row={r} />, csv: (r) => r.daysOfCover ?? '' },
    { key: 'reorderLevel', header: 'Reorder at', align: 'right', sortable: true, hideBelow: 'lg', cell: (r) => count(r.reorderLevel), csv: (r) => r.reorderLevel },
    { key: 'batches', header: 'Batches', csvOnly: true, cell: () => null, csv: (r) => r.batches },
    { key: 'nearestExpiry', header: 'Nearest expiry', sortable: true, hideBelow: 'md', cell: (r) => <NearestExpiry expiry={r.nearestExpiry} tier={r.nearestExpiryTier} />, csv: (r) => r.nearestExpiry ?? '' },
    {
      key: 'value',
      header: 'Stock value',
      align: 'right',
      sortable: true,
      hideBelow: 'lg',
      cell: (r) =>
        !r.mrpValue ? (
          <span className="text-ink-300">—</span>
        ) : (
          <div className="whitespace-nowrap">
            <div className="text-ink-800">{rupee(r.mrpValue)}</div>
            {r.costValue !== null ? <div className="text-caption text-ink-400">cost {rupee(r.costValue)}</div> : null}
          </div>
        ),
      csv: (r) => r.mrpValue ?? '',
    },
    { key: 'costValue', header: 'Value at cost', csvOnly: true, cell: () => null, csv: (r) => r.costValue ?? '' },
    { key: 'flags', header: 'Status', cell: (r) => <StockFlags row={r} />, csv: (r) => r.status },
  ]
  return compact ? cols.map((c) => (['reserved', 'daysOfCover', 'reorderLevel'].includes(c.key) ? { ...c, csvOnly: true } : c)) : cols
}

const signed = (n: number) => (n > 0 ? `+${count(n)}` : n < 0 ? `−${count(-n)}` : '0')

export const movementColumns: Column<Movement>[] = [
  { key: 'at', header: 'When', cell: (m) => <span className="tnum whitespace-nowrap">{dateTime(m.at)}</span>, csv: (m) => m.at },
  { key: 'type', header: 'Type', cell: (m) => <StatusBadge label={MOVEMENT_LABEL[m.type] ?? humanize(m.type)} tone={m.qtyDelta > 0 ? 'success' : m.qtyDelta < 0 ? (['damage', 'expiry_writeoff', 'adjust_out'].includes(m.type) ? 'danger' : 'info') : 'neutral'} />, csv: (m) => m.type },
  { key: 'medicine', header: 'Medicine', cell: (m) => <div className="min-w-0 max-w-[260px]" title={`${m.medicineName} (${m.medicineCode})`}><div className="truncate text-ink-800">{m.medicineName || m.medicineCode}</div><div className="tnum truncate text-caption text-ink-400">Batch {m.batchNo || '—'}</div></div>, csv: (m) => m.medicineName },
  { key: 'medicineCode', header: 'Code', csvOnly: true, cell: () => null, csv: (m) => m.medicineCode },
  { key: 'batchNo', header: 'Batch', csvOnly: true, cell: () => null, csv: (m) => m.batchNo },
  { key: 'qtyDelta', header: 'Qty', align: 'right', cell: (m) => <span className={m.qtyDelta < 0 ? 'text-critical-700' : m.qtyDelta > 0 ? 'text-vital-700' : 'text-ink-400'}>{signed(m.qtyDelta)}</span>, csv: (m) => m.qtyDelta },
  { key: 'reservedDelta', header: 'Reserved', align: 'right', hideBelow: 'lg', cell: (m) => (m.reservedDelta ? signed(m.reservedDelta) : <span className="text-ink-300">—</span>), csv: (m) => m.reservedDelta },
  { key: 'balanceAfter', header: 'Balance', align: 'right', hideBelow: 'md', cell: (m) => count(m.balanceAfter), csv: (m) => m.balanceAfter },
  { key: 'ref', header: 'Reference', hideBelow: 'md', cell: (m) => (m.refCode ? <span className="tnum whitespace-nowrap">{m.refCode}</span> : m.refType ? humanize(m.refType) : '—'), csv: (m) => [m.refType, m.refCode].filter(Boolean).join(' ') },
  { key: 'reason', header: 'Reason', hideBelow: 'xl', cell: (m) => <span className="line-clamp-2 max-w-[220px]" title={[m.reason ? humanize(m.reason) : null, m.note].filter(Boolean).join(' · ')}>{[m.reason ? humanize(m.reason) : null, m.note].filter(Boolean).join(' · ') || '—'}</span>, csv: (m) => [m.reason, m.note].filter(Boolean).join(' — ') },
  { key: 'actor', header: 'By', hideBelow: 'xl', cell: (m) => <span className="whitespace-nowrap">{m.actorName ?? '—'}</span>, csv: (m) => m.actorName ?? '' },
]

/** Demo mode: stock lives only on the KDC+ server. */
export function NeedsServer({ what }: { what: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center" role="status">
      <ServerCrash className="mb-3 size-8 text-ink-300" aria-hidden />
      <p className="font-medium text-ink-700">{what} needs the KDC+ server</p>
      <p className="mt-1 max-w-sm text-body-sm text-ink-500">Partner stock, batches and movements are kept by the KDC+ backend. This demo has no stock data; connect the panel to a server to see it.</p>
    </div>
  )
}
