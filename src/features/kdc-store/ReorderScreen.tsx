'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { ClipboardPlus, RotateCw } from 'lucide-react'
import { ErrorState, PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input, Label } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { count, rupee } from '@/lib/format'
import type { ReorderSuggestion } from '@/services/portal/store'
import { useStoreCaps, useStoreScope } from '../pharmacy-portal/store-scope'
import { rupee2 } from './PurchaseOrderScreen'
import { SupplierPicker, type SupplierRef } from './SupplierPicker'
import { AllClear, Kpi, KpiStrip } from './ui'

const NONE = '__none'

interface Group {
  key: string
  supplier: ReorderSuggestion['lastSupplier']
  rows: ReorderSuggestion[]
}

const groupOf = (rows: ReorderSuggestion[]): Group[] => {
  const map = new Map<string, Group>()
  for (const r of rows) {
    const key = r.lastSupplier?.code ?? NONE
    if (!map.has(key)) map.set(key, { key, supplier: r.lastSupplier, rows: [] })
    map.get(key)!.rows.push(r)
  }
  // Known suppliers by name; medicines never bought before last.
  return [...map.values()].sort((a, b) => (a.key === NONE ? 1 : b.key === NONE ? -1 : (a.supplier?.name ?? '').localeCompare(b.supplier?.name ?? '')))
}

/**
 * Medicines below their reorder level (or out of stock and selling), with a suggested
 * quantity net of what is already on open POs, grouped by the supplier last bought from.
 * Each group becomes a draft PO at the last purchase rates.
 */
export function ReorderScreen() {
  const caps = useStoreCaps()
  const { purchasing } = useStoreScope()
  const res = useResource(purchasing.getReorderSuggestions)
  const groups = res.data ? groupOf(res.data) : null
  const rows = res.data ?? []
  const priced = rows.filter((r) => r.lastPurchaseRate !== null)
  return (
    <>
      <PageHeader title="Reorder" description="Below the reorder level, or out of stock and recently sold. Suggested quantities already leave out what is on order (open and draft purchase orders)." actions={<Button variant="secondary" onClick={res.reload} disabled={res.loading}><RotateCw />Refresh</Button>} />
      {groups && groups.length ? (
        <KpiStrip cols={4}>
          <Kpi label="Medicines to reorder" value={count(rows.length)} hint={`${count(rows.reduce((t, r) => t + r.suggestedQty, 0))} packs suggested`} />
          <Kpi label="Out of stock" tone={rows.some((r) => r.available <= 0) ? 'alert' : 'default'} value={count(rows.filter((r) => r.available <= 0).length)} hint="nothing sellable" />
          <Kpi label="Suppliers" value={count(groups.filter((g) => g.key !== NONE).length)} hint={groups.some((g) => g.key === NONE) ? `${count(groups.find((g) => g.key === NONE)!.rows.length)} with no previous supplier` : 'one draft PO each'} />
          {caps.poMoney ? <Kpi label="Estimated value" value={rupee(priced.reduce((t, r) => t + r.suggestedQty * (r.lastPurchaseRate ?? 0), 0))} hint={`at last rates, excl. GST${priced.length < rows.length ? `; ${rows.length - priced.length} unpriced` : ''}`} /> : <Kpi label="On order already" value={count(rows.reduce((t, r) => t + r.onOrder, 0))} hint="packs on open POs" />}
        </KpiStrip>
      ) : null}
      {res.error ? (
        <ErrorState message={res.error} onRetry={res.reload} />
      ) : !groups ? (
        <div className="space-y-3" aria-busy>
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : !groups.length ? (
        <div className="rounded-card bg-white shadow-tile">
          <AllClear>Nothing to reorder: every medicine is above its reorder level, or already on order.</AllClear>
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => <SupplierGroup key={g.key} group={g} canCreate={caps.poEdit} showRates={caps.poMoney} />)}
        </div>
      )}
    </>
  )
}

function SupplierGroup({ group, canCreate, showRates }: { group: Group; canCreate: boolean; showRates: boolean }) {
  const router = useRouter()
  const { href, purchasing } = useStoreScope()
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(group.rows.map((r) => [r.medicineCode, String(r.suggestedQty)])))
  const [picked, setPicked] = useState<Record<string, boolean>>(() => Object.fromEntries(group.rows.map((r) => [r.medicineCode, true])))
  // Ordered from the last supplier by default; an inactive one can't take new POs, so someone is chosen instead.
  const lastInactive = group.supplier?.status === 'inactive'
  const [supplier, setSupplier] = useState<SupplierRef | null>(group.supplier && !lastInactive ? { code: group.supplier.code, name: group.supplier.name } : null)
  const [busy, setBusy] = useState(false)
  const chosen = group.rows.filter((r) => picked[r.medicineCode])
  const invalid = chosen.filter((r) => !(Number.isInteger(Number(qty[r.medicineCode])) && Number(qty[r.medicineCode]) >= 1))
  const all = chosen.length === group.rows.length
  const gid = `reorder-${group.key}`

  async function create() {
    if (!supplier || !chosen.length || invalid.length) return
    setBusy(true)
    try {
      const po = await purchasing.createPoFromSuggestions(supplier.code, chosen.map((r) => ({ medicineCode: r.medicineCode, qtyOrdered: Number(qty[r.medicineCode]) })))
      toast.success(`Draft ${po.code} created for ${supplier.name}`)
      router.push(href(`/purchase-orders/${encodeURIComponent(po.code)}/edit`))
    } catch (e) {
      // `lines.<i>.medicineCode`: e.g. no earlier purchase rate for that medicine; name it.
      const bad = e instanceof ApiError ? Object.entries(e.fields).find(([k]) => /^lines\.\d+\./.test(k)) : undefined
      const row = bad ? chosen[Number(bad[0].split('.')[1])] : undefined
      toast.error(row ? `${row.name}: ${bad![1][0]}` : errorText(e))
      setBusy(false)
    }
  }

  return (
    <Panel
      title={group.supplier ? <Link href={href(`/suppliers/${encodeURIComponent(group.supplier.code)}`)} className="hover:underline">{group.supplier.name}</Link> : 'No previous supplier'}
      description={group.supplier ? `Last bought from ${group.supplier.name}${lastInactive ? ' (now inactive: choose another supplier)' : ''} · ${count(group.rows.length)} medicines` : `${count(group.rows.length)} medicines not received from a known supplier yet: choose who to order from.`}
      flush
    >
      <div className="scrollbar-thin relative overflow-x-auto">
        <table className="w-full min-w-[640px] text-body-sm" aria-describedby={`${gid}-desc`}>
          <caption id={`${gid}-desc`} className="sr-only">Reorder suggestions{group.supplier ? ` for ${group.supplier.name}` : ''}</caption>
          <thead>
            <tr className="border-b border-ink-50 text-left text-caption text-ink-400">
              <th scope="col" className="w-10 py-2 pl-4">
                <Checkbox checked={all ? true : chosen.length ? 'indeterminate' : false} onCheckedChange={(c) => setPicked(Object.fromEntries(group.rows.map((r) => [r.medicineCode, c === true])))} aria-label="Include all" disabled={!canCreate} />
              </th>
              <th scope="col" className="px-2 py-2 font-medium">Medicine</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">Available</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">Reorder level</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">On order</th>
              {showRates ? <th scope="col" className="px-2 py-2 text-right font-medium">Last rate</th> : null}
              <th scope="col" className="py-2 pr-4 text-right font-medium">Order qty</th>
            </tr>
          </thead>
          <tbody className="tnum divide-y divide-ink-50">
            {group.rows.map((r) => {
              const id = `${gid}-${r.medicineCode}`
              const bad = picked[r.medicineCode] && invalid.includes(r)
              return (
                <tr key={r.medicineCode} className={picked[r.medicineCode] ? undefined : 'text-ink-400'}>
                  <td className="py-1.5 pl-4"><Checkbox checked={Boolean(picked[r.medicineCode])} onCheckedChange={(c) => setPicked((p) => ({ ...p, [r.medicineCode]: c === true }))} aria-label={`Include ${r.name}`} disabled={!canCreate} /></td>
                  <td className="px-2 py-1.5">
                    <Link href={href(`/inventory/${encodeURIComponent(r.medicineCode)}`)} className="font-medium text-ink-800 hover:underline">{r.name || r.medicineCode}</Link>
                    <div className="text-micro text-ink-400">{[r.pack, r.medicineCode].filter(Boolean).join(' · ')}</div>
                  </td>
                  <td className={r.available <= 0 ? 'px-2 py-1.5 text-right font-medium text-critical-700' : 'px-2 py-1.5 text-right'}>{count(r.available)}</td>
                  <td className="px-2 py-1.5 text-right">{count(r.reorderLevel)}</td>
                  <td className="px-2 py-1.5 text-right">{r.onOrder ? count(r.onOrder) : '—'}</td>
                  {showRates ? <td className="px-2 py-1.5 text-right">{r.lastPurchaseRate === null ? '—' : rupee2(r.lastPurchaseRate)}</td> : null}
                  <td className="py-1.5 pr-4 text-right">
                    <Label htmlFor={id} className="sr-only">Order quantity of {r.name}</Label>
                    <Input id={id} type="number" min={1} step={1} inputMode="numeric" value={qty[r.medicineCode] ?? ''} onChange={(e) => setQty((q) => ({ ...q, [r.medicineCode]: e.target.value }))} disabled={!canCreate || !picked[r.medicineCode]} aria-invalid={bad || undefined} className="tnum ml-auto h-8 w-20 text-right" />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {canCreate ? (
        <div className="flex flex-wrap items-end justify-between gap-3 border-t border-ink-50 px-4 py-3">
          <div className="w-full max-w-sm">
            <Label htmlFor={`${gid}-supplier`}>Order from</Label>
            <SupplierPicker id={`${gid}-supplier`} value={supplier} onPick={(x) => setSupplier({ code: x.code, name: x.name })} onClear={() => setSupplier(null)} invalid={lastInactive && !supplier} describedBy={`${gid}-supplier-hint`} />
            <p id={`${gid}-supplier-hint`} className="mt-1 text-caption text-ink-500">
              {lastInactive && !supplier ? `${group.supplier!.name} is inactive: choose an active supplier.` : `${count(chosen.length)} of ${count(group.rows.length)} medicines · rates from the last purchase (edit them in the draft).`}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {invalid.length ? <span className="text-caption text-critical-700" role="status">Quantities must be whole packs, at least 1.</span> : null}
            <Button onClick={() => void create()} disabled={busy || !supplier || !chosen.length || invalid.length > 0}>
              <ClipboardPlus />
              {busy ? 'Creating…' : `Create draft PO (${count(chosen.length)})`}
            </Button>
          </div>
        </div>
      ) : null}
    </Panel>
  )
}
