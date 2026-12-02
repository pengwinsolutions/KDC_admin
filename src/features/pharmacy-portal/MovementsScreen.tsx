'use client'
import Link from 'next/link'
import { useCallback, useState } from 'react'
import { X } from 'lucide-react'
import { DataTable } from '@/components/data/data-table'
import { PageHeader } from '@/components/data/primitives'
import { Input, Label } from '@/components/ui/input'
import { count } from '@/lib/format'
import type { ListParams } from '@/types'
import { MOVEMENT_LABEL, MOVEMENT_TYPES } from '@/services/portal/inventory'
import { movementColumns } from '../inventory/shared'
import { CountTabs, TotalsBar, useListUrl, useUrlSync } from '../kdc-store/ui'
import { useStoreCaps, useStoreScope } from './store-scope'

export type MovementTab = '' | (typeof MOVEMENT_TYPES)[number]

/** The stock ledger: every change to every batch, newest first. `medicineCode` / `batchId` come from links (inventory). */
export function PharmacyMovementsScreen({ medicineCode, batchId, initialType = '', initialFrom, initialTo, initialSearch, initialPage }: { medicineCode?: string; batchId?: string; initialType?: MovementTab; initialFrom?: string; initialTo?: string; initialSearch?: string; initialPage?: number }) {
  const { inv, href, kind } = useStoreScope()
  const caps = useStoreCaps()
  const sync = useUrlSync()
  const onQueryChange = useListUrl([])
  const [type, setTypeState] = useState<MovementTab>(initialType)
  const [from, setFromState] = useState(initialFrom ?? '')
  const [to, setToState] = useState(initialTo ?? '')
  const [summary, setSummary] = useState<{ counts: Record<string, number> | null; totals: Record<string, number> | null } | null>(null)
  const badRange = Boolean(from && to && from > to)
  const fixed = { ...(medicineCode ? { medicineCode } : {}), ...(batchId ? { batchId } : {}), ...(type ? { type } : {}), ...(from ? { from } : {}), ...(to ? { to: badRange ? from : to } : {}) }
  const setType = (t: MovementTab) => {
    setTypeState(t)
    sync({ type: t || null, page: null })
  }
  const fetcher = useCallback(
    async (p: ListParams) => {
      const page = await inv.listMovements(p)
      if (page.counts) setSummary({ counts: page.counts, totals: page.totals })
      return page
    },
    [inv],
  )
  const c = summary?.counts
  // Types that never happened here stay out of the tabs (all of them stay while loading).
  const types = MOVEMENT_TYPES.filter((t) => !c || (c[t] ?? 0) > 0 || t === type)

  return (
    <>
      <PageHeader title="Movements" description="Every stock change: received, reserved for an order, released, dispatched, adjusted or written off." />
      {medicineCode || batchId ? (
        <p className="mb-3 flex flex-wrap items-center gap-2 text-body-sm text-ink-600">
          Showing {medicineCode ? <>medicine <span className="tnum font-medium">{medicineCode}</span></> : null}
          {batchId ? <> batch <span className="tnum font-medium">#{batchId}</span></> : null}
          <Link href={href('/movements')} className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-caption font-medium text-brand-700 ring-1 ring-ink-100 hover:bg-ink-50">
            <X className="size-3" aria-hidden />
            Show all
          </Link>
        </p>
      ) : null}
      <CountTabs<MovementTab> label="Movement type" value={type} onChange={setType} tabs={[{ key: '' as MovementTab, label: 'All', count: c ? (c.all ?? 0) : null }, ...types.map((t) => ({ key: t as MovementTab, label: MOVEMENT_LABEL[t], count: c ? (c[t] ?? 0) : null, tone: ['damage', 'expiry_writeoff'].includes(t) ? ('alert' as const) : undefined }))]} />
      <DataTable
        key={type}
        fetcher={fetcher}
        columns={movementColumns}
        rowKey={(m) => m.id}
        fixedFilters={fixed}
        initialSearch={initialSearch}
        initialPage={type === initialType ? initialPage : undefined}
        onQueryChange={onQueryChange}
        prefsKey={`${kind}-movements`}
        searchPlaceholder="Search medicine, batch, reference"
        exportName={caps.exportCsv ? `kdc-stock-movements${type ? `-${type}` : ''}` : undefined}
        emptyTitle="No stock movements"
        emptyBody="Receiving stock, orders and adjustments appear here."
        toolbar={
          <div className="flex items-end gap-2">
            <div>
              <Label htmlFor="mv-from" className="sr-only">From date</Label>
              <Input id="mv-from" type="date" value={from} max={to || undefined} onChange={(e) => { setFromState(e.target.value); sync({ from: e.target.value }) }} aria-label="From date" className="h-9 w-[150px]" />
            </div>
            <span className="pb-2 text-caption text-ink-400" aria-hidden>to</span>
            <div>
              <Label htmlFor="mv-to" className="sr-only">To date</Label>
              <Input id="mv-to" type="date" value={to} min={from || undefined} onChange={(e) => { setToState(e.target.value); sync({ to: e.target.value }) }} aria-label="To date" className="h-9 w-[150px]" />
            </div>
          </div>
        }
      />
      {summary?.totals ? (
        <TotalsBar
          label="Packs in this view"
          items={[
            { label: 'In', value: <span className="text-vital-700">+{count(summary.totals.packsIn ?? 0)}</span> },
            { label: 'Out', value: <span className="text-critical-700">−{count(summary.totals.packsOut ?? 0)}</span> },
            { label: 'Net', value: count((summary.totals.packsIn ?? 0) - (summary.totals.packsOut ?? 0)), strong: true },
          ]}
        />
      ) : null}
    </>
  )
}
