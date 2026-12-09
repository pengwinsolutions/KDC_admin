'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { ArrowRightLeft, Ban, CircleCheck, ClipboardPlus, Eye, FileUp, PackagePlus, SlidersHorizontal } from 'lucide-react'
import { DataTable, type Column, type RowAction } from '@/components/data/data-table'
import { PageHeader } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { count, rupee } from '@/lib/format'
import { act } from '@/lib/task'
import type { ListParams } from '@/types'
import type { InventoryRow, InventorySummary } from '@/services/portal/inventory'
import { createPosFromItems, type FromItemsResult } from '@/services/portal/store'
import { listUnavailable } from '@/services/portal/compliance'
import { openForm } from '@/store/overlay.store'
import { toast } from 'sonner'
import { inventoryColumns, inventoryFilters } from '../inventory/shared'
import { CountChips, TotalsBar, useListUrl } from '../kdc-store/ui'
import { useStoreCaps, useStoreScope } from './store-scope'
// Wave 3: "Available to order" per medicine (catalogue.edit), in the Partner portal only.
import { AvailabilitySwitch, setMedicinesAvailable, UnavailableList } from './availability'
import { useCan } from './settings/shared'

/** Quick filters: links (shareable, and the Overview's tiles open the same views), each with its count. */
const CHIPS: { label: string; query: Record<string, string>; count: keyof InventorySummary['counts']; tone?: 'alert' | 'warn' }[] = [
  { label: 'All', query: {}, count: 'all' },
  { label: 'Out of stock', query: { stock: 'out' }, count: 'out', tone: 'alert' },
  { label: 'Low stock', query: { stock: 'low' }, count: 'low', tone: 'warn' },
  { label: 'Expired', query: { expiry: 'expired' }, count: 'expired', tone: 'alert' },
  { label: 'Expiring ≤ 30 days', query: { expiry: '30' }, count: '30', tone: 'warn' },
  { label: '31–90 days', query: { expiry: '90' }, count: '90' },
  { label: 'In stock', query: { stock: 'ok' }, count: 'ok' },
]

/** The "Orderable" column right after the medicine, where it's seen without scrolling. */
const withAvailability = (cols: Column<InventoryRow>[], col: Column<InventoryRow>) => {
  const at = cols.findIndex((c) => c.key === 'name') + 1
  return [...cols.slice(0, at), col, ...cols.slice(at)]
}

export function PharmacyInventoryScreen({ initial, initialSearch, initialPage }: { initial: Record<string, string>; initialSearch?: string; initialPage?: number }) {
  const router = useRouter()
  const { inv, href: at, kind } = useStoreScope()
  const caps = useStoreCaps()
  const [signal, reload] = useReloader()
  const [summary, setSummary] = useState<InventorySummary | null>(null)
  const [made, setMade] = useState<FromItemsResult | null>(null)
  const onQueryChange = useListUrl(['stock', 'expiry'])
  const href = (r: InventoryRow) => at(`/inventory/${encodeURIComponent(r.medicineCode)}`)
  const key = JSON.stringify(initial)
  const can = useCan()
  const portal = kind === 'portal'
  const canAvail = portal && can('catalogue.edit')
  const fetchUnavailable = useCallback(() => (portal ? listUnavailable() : Promise.resolve([])), [portal])
  const unavailable = useResource(fetchUnavailable, String(signal))
  const availabilityColumn: Column<InventoryRow> = {
    key: 'available_to_order',
    header: 'Orderable',
    cell: (r) => <AvailabilitySwitch code={r.medicineCode} name={r.name} unavailable={Boolean(r.markedUnavailable)} canEdit={canAvail} onChanged={reload} />,
    csv: (r) => (r.markedUnavailable ? 'unavailable' : 'available'),
  }

  // The list call also brings the chip counts and the totals of the filtered rows.
  const fetcher = useCallback(
    async (p: ListParams) => {
      const page = await inv.listInventory(p)
      if (page.summary) setSummary(page.summary)
      return page
    },
    [inv],
  )

  const actions = (r: InventoryRow): RowAction[] => [
    { label: 'Open batches', icon: Eye, onSelect: () => router.push(href(r)) },
    // The movements report needs reports.view (as on the item screen).
    ...(caps.reports ? [{ label: 'Movements', icon: ArrowRightLeft, onSelect: () => router.push(at(`/movements?medicineCode=${encodeURIComponent(r.medicineCode)}`)) }] : []),
  ]

  const setLevels = (rows: InventoryRow[], clear: () => void) =>
    openForm<{ reorderLevel: number; reorderQty: number | string }>({
      title: `Set reorder level for ${count(rows.length)} medicine${rows.length === 1 ? '' : 's'}`,
      description: 'Low stock is flagged at or below this level. Leave reorder qty empty to keep each medicine’s own.',
      fields: [
        { name: 'reorderLevel', label: 'Reorder level (packs)', type: 'number', required: true, min: 0, max: 100000 },
        { name: 'reorderQty', label: 'Reorder qty (packs, optional)', type: 'number', min: 1, max: 100000 },
      ],
      submitLabel: 'Save levels',
      onSubmit: async (v) => {
        const n = v.reorderQty === '' ? NaN : Number(v.reorderQty)
        const qty = Number.isFinite(n) && n >= 1 ? n : undefined
        await act(() => inv.saveReorderLevels({ medicineCodes: rows.map((r) => r.medicineCode), reorderLevel: Number(v.reorderLevel), ...(qty ? { reorderQty: qty } : {}) }), (x) => `Reorder level saved for ${count(x.updated)} medicine${x.updated === 1 ? '' : 's'}`)
        clear()
        reload()
      },
    })

  const createPos = async (rows: InventoryRow[], clear: () => void) => {
    try {
      const r = await createPosFromItems(rows.map((x) => x.medicineCode))
      clear()
      if (r.created.length === 1 && !r.skipped.length) {
        toast.success(`Draft ${r.created[0].code} created for ${r.created[0].supplier.name}`)
        router.push(at(`/purchase-orders/${encodeURIComponent(r.created[0].code)}/edit`))
        return
      }
      setMade(r)
    } catch (e) {
      toast.error(errorText(e))
    }
  }

  const t = summary?.totals
  return (
    <>
      <PageHeader
        title="Inventory"
        description={`${kind === 'admin' ? 'KDC+ Store stock' : 'Your stock'} in packs. Available = on hand − reserved; days of cover = available ÷ average daily sales over the last 30 days.`}
        actions={
          caps.receive || caps.adjust ? (
            <div className="flex gap-2">
              {caps.adjust ? <Button asChild variant="secondary"><Link href={at('/inventory/import')}><FileUp />Import stock</Link></Button> : null}
              {caps.receive ? <Button asChild><Link href={at('/receipts/new')}><PackagePlus />Receive stock</Link></Button> : null}
            </div>
          ) : undefined
        }
      />
      <CountChips
        label="Quick filters"
        chips={CHIPS.map((c) => {
          const qs = new URLSearchParams(c.query).toString()
          return { label: c.label, href: at(`/inventory${qs ? `?${qs}` : ''}`), active: JSON.stringify(c.query) === key, count: summary?.counts[c.count] ?? null, tone: c.tone }
        })}
      />
      {portal && unavailable.data?.length ? <UnavailableList rows={unavailable.data} canEdit={canAvail} onChanged={reload} /> : null}
      <DataTable
        key={key}
        fetcher={fetcher}
        columns={portal ? withAvailability(inventoryColumns(href), availabilityColumn) : inventoryColumns(href)}
        rowClassName={(r) => (r.markedUnavailable ? 'bg-ink-50/40' : undefined)}
        rowKey={(r) => r.medicineCode}
        filters={inventoryFilters}
        initialFilters={initial}
        initialSearch={initialSearch}
        initialPage={initialPage}
        onQueryChange={onQueryChange}
        reloadSignal={signal}
        prefsKey={`${kind}-inventory`}
        searchPlaceholder="Search medicine, code or category"
        onRowClick={(r) => router.push(href(r))}
        actions={actions}
        exportName="kdc-inventory"
        emptyTitle="No stock yet"
        emptyBody="Receive stock against a supplier invoice to fill the inventory."
        bulkActions={
          (kind === 'admin' && caps.operate) || caps.adjust || canAvail
            ? (rows, clear) => (
                <>
                  {canAvail ? (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => void setMedicinesAvailable(rows.map((r) => r.medicineCode), false, () => (clear(), reload()))}>
                        <Ban />
                        Mark unavailable
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => void setMedicinesAvailable(rows.map((r) => r.medicineCode), true, () => (clear(), reload()))}>
                        <CircleCheck />
                        Mark available
                      </Button>
                    </>
                  ) : null}
                  {kind === 'admin' && caps.operate ? (
                    <Button size="sm" onClick={() => void createPos(rows, clear)}>
                      <ClipboardPlus />
                      Create purchase order
                    </Button>
                  ) : null}
                  {caps.adjust ? (
                    <Button size="sm" variant="secondary" onClick={() => setLevels(rows, clear)}>
                      <SlidersHorizontal />
                      Set reorder level
                    </Button>
                  ) : null}
                </>
              )
            : undefined
        }
      />
      {t ? (
        <TotalsBar
          label={`${count(t.medicines)} medicine${t.medicines === 1 ? '' : 's'}`}
          items={[
            { label: 'On hand', value: `${count(t.onHand)} packs` },
            { label: 'Available', value: `${count(t.available)} packs` },
            { label: 'Value at MRP', value: rupee(t.mrpValue), strong: true },
            ...(t.costValue !== null ? [{ label: 'At cost', value: rupee(t.costValue), strong: true }] : []),
          ]}
        />
      ) : null}
      <Dialog open={made !== null} onOpenChange={(o) => !o && setMade(null)}>
        {made ? (
          <DialogContent title={made.created.length ? `${count(made.created.length)} draft purchase order${made.created.length === 1 ? '' : 's'} created` : 'No purchase order created'} description="One draft per supplier the medicines were last bought from, at the last rates. Review and place them.">
            <DialogBody className="space-y-4">
              {made.created.length ? (
                <ul className="divide-y divide-ink-50 rounded-tile ring-1 ring-ink-100">
                  {made.created.map((c) => (
                    <li key={c.code} className="flex items-center justify-between gap-3 px-3 py-2 text-body-sm">
                      <div className="min-w-0">
                        <Link href={at(`/purchase-orders/${encodeURIComponent(c.code)}/edit`)} className="tnum font-medium text-brand-700 hover:underline">{c.code}</Link>
                        <div className="truncate text-caption text-ink-500">{c.supplier.name}</div>
                      </div>
                      <div className="tnum shrink-0 text-right text-caption text-ink-500">
                        {count(c.lines)} line{c.lines === 1 ? '' : 's'}
                        {c.total !== null ? <div className="font-medium text-ink-800">{rupee(c.total)}</div> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
              {made.skipped.length ? (
                <div>
                  <p className="mb-1 text-caption font-semibold tracking-wide text-ink-500 uppercase">Left out ({count(made.skipped.length)})</p>
                  <ul className="space-y-1 text-body-sm">
                    {made.skipped.map((x) => (
                      <li key={x.medicineCode}>
                        <span className="font-medium text-ink-800">{x.name}</span> <span className="text-ink-500">· {x.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </DialogBody>
            <DialogFooter>
              <Button variant="secondary" onClick={() => setMade(null)}>Close</Button>
              <Button asChild><Link href={at('/purchase-orders?status=draft')}>Open draft POs</Link></Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  )
}
