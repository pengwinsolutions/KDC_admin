'use client'
import Link from 'next/link'
import { useCallback, useState } from 'react'
import { CalendarClock, CalendarX2, Download, Hourglass, Undo2 } from 'lucide-react'
import { PageHeader, Panel, StatusBadge } from '@/components/data/primitives'
import { SimpleTable, type SimpleColumn } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { useResource } from '@/hooks/useResource'
import { downloadCsv } from '@/lib/csv'
import { count, date, rupee } from '@/lib/format'
import { TIER_LABEL, type ExpiryRow, type ExpiryTier } from '@/services/portal/inventory'
import { TIER_TONE } from '../inventory/shared'
import { AllClear, CountTabs, Kpi, KpiStrip, TotalsBar, useUrlSync } from '../kdc-store/ui'
import { useStoreScope } from './store-scope'
import { useStoreCaps } from './store-scope'
// Wave 4: "Return to supplier" (Partner portal, purchasing.edit).
import { ReturnToSupplierDialog, type ReturnSource } from './purchasing/ReturnToSupplierDialog'

const TIERS: ExpiryTier[] = ['expired', '30', '90', 'later']
const TAB_LABEL: Record<ExpiryTier, string> = { expired: 'Expired', '30': '≤ 30 days', '90': '31–90 days', later: 'Later' }
const DESCRIBE: Record<ExpiryTier, string> = {
  expired: 'Past expiry: can’t be sold. Return them to the supplier, or write them off from the medicine’s batches.',
  '30': 'Expiring within 30 days: usually too short-dated to sell. Clear, return or write them off.',
  '90': 'Expiring within the near-expiry window: sell these first (FEFO picks them first).',
  later: 'Everything else in stock.',
}
const EMPTY: Record<ExpiryTier, string> = { expired: 'No expired stock on the shelf.', '30': 'Nothing expires in the next 30 days.', '90': 'Nothing in the near-expiry window.', later: 'No other stock.' }

const left = (r: ExpiryRow) => (r.daysLeft === null ? '—' : r.daysLeft < 0 ? `${-r.daysLeft} d ago` : r.daysLeft === 0 ? 'Today' : `${r.daysLeft} d`)

/** Batches in stock by expiry tier, with the value at risk per tier (MRP for everyone, cost with inventory.costs ⇔ pharmacy.approve). */
export function PharmacyExpiryReportScreen({ initialTier }: { initialTier?: ExpiryTier }) {
  const { inv, href, kind } = useStoreScope()
  const caps = useStoreCaps()
  // Values at cost follow inventory.costs (KDC+ Store: pharmacy.approve).
  const owner = caps.costs
  // Supplier returns: the Partner portal's (Wave 4); the KDC+ Store has none yet.
  const canReturn = kind === 'portal' && caps.poEdit
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [returning, setReturning] = useState<ReturnSource | null>(null)
  const sync = useUrlSync()
  const [tier, setTierState] = useState<ExpiryTier>(initialTier ?? 'expired')
  const setTier = (t: ExpiryTier) => {
    setTierState(t)
    setPicked(new Set())
    sync({ tier: t === 'expired' ? null : t })
  }
  const fetchRows = useCallback(() => inv.getExpiryReport(tier), [inv, tier])
  const res = useResource(fetchRows, tier)
  const rows = res.data?.rows ?? null
  const buckets = res.data?.buckets ?? null
  const showCost = owner && Boolean(buckets ? buckets.expired.valueAtCost !== null : rows?.some((r) => r.valueAtCost !== null))
  const qty = (rows ?? []).reduce((t, r) => t + r.qtyOnHand, 0)
  const mrpValue = (rows ?? []).reduce((t, r) => t + r.mrpValue, 0)
  const cost = (rows ?? []).reduce((t, r) => t + (r.valueAtCost ?? 0), 0)

  const exportCsv = () => {
    if (!rows) return
    const header = ['Medicine code', 'Medicine', 'Batch', 'Expiry', 'Days left', 'Qty on hand', 'MRP', 'Value at MRP', ...(showCost ? ['Value at cost'] : []), 'Supplier']
    downloadCsv(`kdc-expiry-${tier}.csv`, header, rows.map((r) => [r.medicineCode, r.name, r.batchNo, r.expiryDate ?? '', r.daysLeft ?? '', r.qtyOnHand, r.mrp, r.mrpValue, ...(showCost ? [r.valueAtCost ?? ''] : []), r.supplierName ?? '']))
  }

  const risk = (t: ExpiryTier) => {
    const b = buckets?.[t]
    if (!b) return { value: '—', hint: undefined }
    return { value: rupee(b.mrpValue), hint: `${count(b.batches)} batch${b.batches === 1 ? '' : 'es'} · ${count(b.qtyOnHand)} packs${showCost && b.valueAtCost !== null ? ` · cost ${rupee(b.valueAtCost)}` : ''}` }
  }

  const reasonFor = (t: ExpiryTier): 'expired' | 'near_expiry' => (t === 'expired' ? 'expired' : 'near_expiry')
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const allPicked = Boolean(rows?.length) && rows!.every((r) => picked.has(r.batchId))
  const returnRows = (list: ExpiryRow[]) => setReturning({ kind: 'batches', batchIds: list.map((r) => r.batchId), reason: reasonFor(tier), label: list.length === 1 ? `${list[0].name}, batch ${list[0].batchNo} (${count(list[0].qtyOnHand)} on hand)` : `${list.length} batches, ${count(list.reduce((t, r) => t + r.qtyOnHand, 0))} packs on hand` })

  const columns: SimpleColumn<ExpiryRow>[] = [
    { key: 'name', header: 'Medicine', cell: (r) => r.name || r.medicineCode },
    { key: 'batch', header: 'Batch', hideBelow: 'sm', cell: (r) => <span className="tnum">{r.batchNo}</span> },
    { key: 'expiry', header: 'Expiry', cell: (r) => <span className="tnum whitespace-nowrap">{date(r.expiryDate)}</span> },
    { key: 'left', header: 'Left', hideBelow: 'sm', cell: (r) => <StatusBadge label={left(r)} tone={TIER_TONE[tier]} /> },
    { key: 'qty', header: 'On hand', align: 'right', cell: (r) => count(r.qtyOnHand) },
    { key: 'mrp', header: 'MRP', align: 'right', hideBelow: 'lg', cell: (r) => rupee(r.mrp) },
    { key: 'value', header: 'Value (MRP)', align: 'right', hideBelow: 'md', cell: (r) => rupee(r.mrpValue) },
    ...(showCost ? [{ key: 'cost', header: 'At cost', align: 'right' as const, hideBelow: 'md' as const, cell: (r: ExpiryRow) => (r.valueAtCost === null ? '—' : rupee(r.valueAtCost)) }] : []),
    { key: 'supplier', header: 'Supplier', hideBelow: 'lg', cell: (r) => <span className="line-clamp-1" title={r.supplierName ?? undefined}>{r.supplierName ?? '—'}</span> },
  ]
  const actionable = tier === 'expired' || tier === '30'

  return (
    <>
      <PageHeader title="Expiry report" description="Batches in stock by how soon they expire (dates in India time), with the value at risk." actions={caps.exportCsv ? <Button variant="secondary" onClick={exportCsv} disabled={!rows?.length}><Download />Export CSV</Button> : undefined} />
      <ReturnToSupplierDialog source={returning} onClose={() => setReturning(null)} onDone={(r) => r.created.length && (setPicked(new Set()), res.reload())} />
      <KpiStrip cols={4} loading={!buckets && res.loading}>
        <Kpi label="Expired" icon={CalendarX2} tone={buckets?.expired.batches ? 'alert' : 'default'} value={risk('expired').value} hint={risk('expired').hint} />
        <Kpi label="Expiring ≤ 30 days" icon={Hourglass} tone={buckets?.['30'].batches ? 'warn' : 'default'} value={risk('30').value} hint={risk('30').hint} />
        <Kpi label="31–90 days" icon={CalendarClock} value={risk('90').value} hint={risk('90').hint} />
        <Kpi label="Later" value={risk('later').value} hint={risk('later').hint} />
      </KpiStrip>
      <CountTabs<ExpiryTier>
        label="Expiry tiers"
        value={tier}
        onChange={setTier}
        tabs={TIERS.map((t) => ({ key: t, label: TAB_LABEL[t], count: buckets?.[t].batches ?? null, tone: t === 'expired' ? 'alert' : t === '30' ? 'warn' : undefined }))}
      />
      <Panel
        title={TIER_LABEL[tier]}
        description={DESCRIBE[tier]}
        flush
        actions={
          canReturn && rows?.length ? (
            <span className="inline-flex items-center gap-2">
              <Button size="sm" variant="ghost" onClick={() => setPicked(allPicked ? new Set() : new Set(rows.map((r) => r.batchId)))}>{allPicked ? 'Clear selection' : 'Select all'}</Button>
              <Button size="sm" onClick={() => returnRows(rows.filter((r) => picked.has(r.batchId)))} disabled={!picked.size}><Undo2 />Return to supplier{picked.size ? ` (${picked.size})` : ''}</Button>
            </span>
          ) : undefined
        }
      >
        {rows && !rows.length && !res.loading ? (
          <AllClear>{EMPTY[tier]}</AllClear>
        ) : (
          <SimpleTable
            rows={rows}
            loading={res.loading}
            error={res.error}
            onRetry={res.reload}
            rowKey={(r) => `${r.medicineCode}:${r.batchNo}`}
            href={(r) => href(`/inventory/${encodeURIComponent(r.medicineCode)}`)}
            caption={`Batches: ${TIER_LABEL[tier]}`}
            columns={columns}
            actions={
              actionable || canReturn
                ? (r) => (
                    <span className="inline-flex items-center gap-1">
                      {actionable && owner ? (
                        <Button variant="ghost" size="sm" asChild>
                          <Link href={href(`/inventory/${encodeURIComponent(r.medicineCode)}`)}>Write off</Link>
                        </Button>
                      ) : null}
                      {canReturn ? (
                        <>
                          <Button variant="ghost" size="sm" onClick={() => returnRows([r])}>
                            <Undo2 />
                            Return
                          </Button>
                          <Checkbox className="ml-1" checked={picked.has(r.batchId)} onCheckedChange={() => toggle(r.batchId)} aria-label={`Select ${r.name}, batch ${r.batchNo} to return`} />
                        </>
                      ) : null}
                    </span>
                  )
                : undefined
            }
          />
        )}
      </Panel>
      {rows?.length ? (
        <TotalsBar
          label={`${count(rows.length)} batch${rows.length === 1 ? '' : 'es'}`}
          items={[{ label: 'On hand', value: `${count(qty)} packs` }, { label: 'Value at MRP', value: rupee(mrpValue), strong: true }, ...(showCost ? [{ label: 'At cost', value: rupee(cost), strong: true }] : [])]}
        />
      ) : null}
    </>
  )
}
