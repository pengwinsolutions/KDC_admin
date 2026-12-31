'use client'
import Link from 'next/link'
import { useCallback } from 'react'
import { ArrowLeft, ArrowRightLeft, MapPin, Settings2, SlidersHorizontal } from 'lucide-react'
import { ErrorState, KV, PageHeader, Panel, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { ImageField } from '@/components/forms/ImageField'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { count, date, rupee } from '@/lib/format'
import { fromDataUrl } from '@/lib/picture'
import { act } from '@/lib/task'
import { setCataloguePhoto } from '@/services/portal/compliance'
import { ADJUST_REASONS, ADJUST_REASON_LABEL, ADJUST_TYPES, ADJUST_TYPE_LABEL, type AdjustReason, type AdjustType, type Batch } from '@/services/portal/inventory'
import { confirmAction, openForm } from '@/store/overlay.store'
import { ExpiryChip } from '../inventory/shared'
import { useStoreCaps, useStoreScope } from './store-scope'
// Wave 3: "Available to order" (catalogue.edit), Partner portal only.
import { AvailabilitySwitch } from './availability'
import { useCan } from './settings/shared'

const OUT: AdjustType[] = ['adjust_out', 'damage', 'expiry_writeoff']
const free = (b: Batch) => b.qtyOnHand - b.qtyReserved
const batchEditWhat = (c: { racks: boolean; adjust: boolean }) => (c.racks && c.adjust ? 'rack or status' : c.adjust ? 'status' : 'rack')
const batchEditLabel = (c: { racks: boolean; adjust: boolean }) => (c.racks && c.adjust ? 'Rack / status' : c.adjust ? 'Status' : 'Rack')
const batchLabel = (b: Batch) => `${b.batchNo} · exp ${date(b.expiryDate)} · ${b.qtyOnHand} on hand`

export function PharmacyInventoryItemScreen({ code }: { code: string }) {
  const { inv, href, kind } = useStoreScope()
  const caps = useStoreCaps()
  const can = useCan()
  // Purchase costs follow inventory.costs (KDC+ Store: pharmacy.approve); adjusting follows its own permission.
  const owner = caps.costs
  const fetchItem = useCallback(() => inv.getInventoryItem(code), [inv, code])
  const res = useResource(fetchItem, code)
  const item = res.data

  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!item) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  const m = item.medicine
  const batches = item.batches
  const onHand = batches.reduce((t, b) => t + b.qtyOnHand, 0)
  const reserved = batches.reduce((t, b) => t + b.qtyReserved, 0)
  const sellable = item.available ?? batches.filter((b) => b.status === 'active' && b.tier !== 'expired').reduce((t, b) => t + free(b), 0)

  /** ★ Adjust one batch (or choose the batch, from the header). */
  const adjust = (b?: Batch) =>
    openForm<{ batchId: string; type: AdjustType; qty: number; reason: AdjustReason; note: string }>({
      title: b ? `Adjust batch ${b.batchNo}` : `Adjust stock of ${m.name}`,
      description: 'Every change is recorded in the stock ledger with your name. Stock reserved for orders can’t be removed.',
      fields: [
        ...(b ? [] : [{ name: 'batchId', label: 'Batch', type: 'select' as const, required: true, full: true, options: batches.map((x) => ({ value: x.id, label: batchLabel(x) })) }]),
        { name: 'type', label: 'Adjustment', type: 'select', required: true, full: true, options: ADJUST_TYPES.map((t) => ({ value: t, label: ADJUST_TYPE_LABEL[t] })) },
        {
          name: 'qty',
          label: 'Quantity (packs)',
          type: 'number',
          required: true,
          min: 1,
          max: 100000,
          validate: (v, all) => {
            const target = b ?? batches.find((x) => x.id === all.batchId)
            if (target && OUT.includes(all.type as AdjustType) && Number(v) > free(target)) return `Only ${free(target)} can be removed (${target.qtyReserved} reserved).`
            return undefined
          },
        },
        { name: 'reason', label: 'Reason', type: 'select', required: true, options: ADJUST_REASONS.map((r) => ({ value: r, label: ADJUST_REASON_LABEL[r] })) },
        { name: 'note', label: 'Note', type: 'textarea', full: true, placeholder: 'Optional: what happened', validate: (v, all) => (all.reason === 'other' && !String(v).trim() ? 'Say what happened.' : undefined) },
      ],
      initial: { batchId: b?.id, type: b?.tier === 'expired' ? 'expiry_writeoff' : undefined, reason: b?.tier === 'expired' ? 'expired' : undefined },
      submitLabel: 'Record adjustment',
      onSubmit: async (v) => {
        await act(() => inv.adjustStock({ batchId: b?.id ?? v.batchId, type: v.type, qty: v.qty, reason: v.reason, note: v.note }), 'Stock adjusted')
        res.reload()
      },
    })

  /** Rack (receiving); quarantine (adjusting) takes a batch out of sale without writing it off. */
  const editBatch = (b: Batch) =>
    openForm<{ rackLocation: string; status: 'active' | 'quarantined' }>({
      title: `Batch ${b.batchNo}`,
      fields: [
        ...(caps.racks ? [{ name: 'rackLocation', label: 'Rack / shelf', placeholder: 'e.g. A3-2', full: !caps.adjust || b.status === 'recalled' }] : []),
        ...(caps.adjust && b.status !== 'recalled' ? [{ name: 'status', label: 'Status', type: 'select' as const, required: true, options: [{ value: 'active', label: 'Active (sellable)' }, { value: 'quarantined', label: 'Quarantined (not sold)' }], hint: 'Quarantined stock isn’t reserved or dispatched.' }] : []),
      ],
      initial: { rackLocation: b.rackLocation ?? '', status: b.status === 'recalled' ? undefined : b.status },
      submitLabel: 'Save',
      onSubmit: async (v) => {
        await act(() => inv.updateBatch(b.id, { ...(caps.racks ? { rackLocation: v.rackLocation || null } : {}), ...(caps.adjust && v.status && v.status !== b.status ? { status: v.status } : {}) }), 'Batch updated')
        res.reload()
      },
    })

  const settings = () =>
    openForm<{ reorderLevel: number; reorderQty: number }>({
      title: 'Reorder settings',
      description: `You’re alerted when available stock of ${m.name} falls to the reorder level.`,
      fields: [
        { name: 'reorderLevel', label: 'Reorder level (packs)', type: 'number', required: true, min: 0, max: 100000 },
        { name: 'reorderQty', label: 'Usual order quantity (packs)', type: 'number', min: 1, max: 100000, hint: 'Optional: leave empty for none.' },
      ],
      initial: { reorderLevel: item.reorderLevel, reorderQty: item.reorderQty ?? '' },
      submitLabel: 'Save',
      onSubmit: async (v) => {
        await act(() => inv.saveReorderSettings(m.code, { reorderLevel: v.reorderLevel, reorderQty: v.reorderQty || null }), 'Reorder settings saved')
        res.reload()
      },
    })

  /** Saved at once; '' removes it. */
  const savePhoto = (value: string) => {
    if (value) return void act(() => setCataloguePhoto(m.code, fromDataUrl(value)), 'Picture saved').then(res.reload, () => undefined)
    confirmAction({
      title: 'Remove this picture?',
      description: 'Patients will see a generic pack instead.',
      confirmLabel: 'Remove',
      destructive: true,
      onConfirm: async () => {
        await act(() => setCataloguePhoto(m.code, null), 'Picture removed')
        res.reload()
      },
    })
  }

  return (
    <>
      <Link href={href('/inventory')} className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
        <ArrowLeft className="size-3.5" />
        Inventory
      </Link>
      <PageHeader
        title={m.name || m.code}
        description={[m.strength, m.pack, m.manufacturer, m.code].filter(Boolean).join(' · ')}
        actions={
          <>
            {caps.reports ? <Button variant="secondary" asChild><Link href={href(`/movements?medicineCode=${encodeURIComponent(m.code)}`)}><ArrowRightLeft />Movements</Link></Button> : null}
            {caps.adjust ? <Button variant="secondary" onClick={settings}><Settings2 />Reorder settings</Button> : null}
            {caps.adjust && batches.length ? <Button onClick={() => adjust()}><SlidersHorizontal />Adjust stock</Button> : null}
          </>
        }
      />
      {kind === 'portal' ? (
        <div className={item.markedUnavailable ? 'mb-4 flex flex-wrap items-center gap-3 rounded-tile bg-critical-50 px-4 py-3 ring-1 ring-inset ring-critical-200' : 'mb-4 flex flex-wrap items-center gap-3 rounded-tile bg-white px-4 py-3 shadow-tile'}>
          <AvailabilitySwitch code={m.code} name={m.name || m.code} unavailable={Boolean(item.markedUnavailable)} canEdit={can('catalogue.edit')} onChanged={res.reload} withLabel />
          <p className="min-w-0 flex-1 text-caption text-ink-500">
            {item.markedUnavailable ? 'KDC+ won’t assign orders that need this medicine to your store, and its stock here isn’t sold. Orders you already have keep their reserved stock.' : 'Switch off when you can’t supply it (e.g. a recall or shortage): KDC+ then sends those orders to another store.'}
          </p>
        </div>
      ) : null}
      {kind === 'portal' ? (
        <Panel title="Picture" className="mb-4">
          {m.photoEditable && can('catalogue.edit') ? (
            <ImageField id="medicine-picture" value={m.photoUrl ?? ''} onChange={savePhoto} />
          ) : m.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={m.photoUrl} alt={`Picture of ${m.name}`} className="size-20 rounded-tile bg-ink-50 object-contain ring-1 ring-ink-100 ring-inset" />
          ) : null}
          <p className="mt-2 text-caption text-ink-500">
            {!m.photoEditable ? 'Added by KDC+ or another pharmacy. Ask KDC+ to change it.' : can('catalogue.edit') ? 'A clear photo of the pack (JPG, PNG or WebP). Patients see it, and every KDC+ pharmacy shares it.' : m.photoUrl ? 'You don’t have access to change it.' : 'No picture yet.'}
          </p>
        </Panel>
      ) : null}
      <StatRow count={4}>
        <StatTile label="On hand" value={count(onHand)} />
        <StatTile label="Reserved for orders" value={count(reserved)} />
        <StatTile label="Sellable now" value={count(sellable)} alert={sellable <= item.reorderLevel} hint={sellable <= item.reorderLevel ? 'At or below the reorder level' : undefined} />
        <StatTile label="Reorder level" value={count(item.reorderLevel)} hint={item.reorderQty ? `Usual order: ${count(item.reorderQty)}` : undefined} />
      </StatRow>
      <Panel title="Batches" description="Earliest expiry first: orders are filled from these (FEFO)." flush>
        <SimpleTable
          rows={batches}
          rowKey={(b) => b.id}
          caption={`Batches of ${m.name}`}
          emptyTitle="No batches"
          emptyBody="Receive stock to add batches."
          columns={[
            { key: 'batchNo', header: 'Batch', cell: (b) => <div><div className="tnum font-medium text-ink-800">{b.batchNo}</div>{b.mfgDate ? <div className="tnum text-caption text-ink-400">Mfg {date(b.mfgDate)}</div> : null}</div> },
            { key: 'expiry', header: 'Expiry', cell: (b) => <ExpiryChip expiry={b.expiryDate} tier={b.tier} /> },
            { key: 'onHand', header: 'On hand', align: 'right', cell: (b) => count(b.qtyOnHand) },
            { key: 'reserved', header: 'Reserved', align: 'right', hideBelow: 'sm', cell: (b) => count(b.qtyReserved) },
            { key: 'mrp', header: 'MRP', align: 'right', hideBelow: 'md', cell: (b) => rupee(b.mrp) },
            ...(owner
              ? [
                  { key: 'rate', header: 'Cost (excl. GST)', align: 'right' as const, hideBelow: 'lg' as const, cell: (b: Batch) => (b.purchaseRate === null ? '—' : `₹${b.purchaseRate.toFixed(2)}`) },
                  { key: 'gst', header: 'GST', align: 'right' as const, hideBelow: 'lg' as const, cell: (b: Batch) => (b.purchaseGstRate === null ? '—' : `${b.purchaseGstRate}%`) },
                ]
              : []),
            { key: 'supplier', header: 'Supplier', hideBelow: 'lg', cell: (b) => b.supplierName ?? '—' },
            { key: 'rack', header: 'Rack', hideBelow: 'md', cell: (b) => b.rackLocation ?? '—' },
            { key: 'status', header: 'Status', cell: (b) => <StatusBadge label={b.status === 'active' ? 'Active' : b.status === 'quarantined' ? 'Quarantined' : 'Recalled'} tone={b.status === 'active' ? 'success' : b.status === 'quarantined' ? 'pending' : 'danger'} /> },
          ]}
          actions={(b) => (
            <span className="inline-flex gap-1">
              {caps.racks || (caps.adjust && b.status !== 'recalled') ? <Button variant="ghost" size="sm" onClick={() => editBatch(b)} aria-label={`Edit ${batchEditWhat(caps)} of batch ${b.batchNo}`}><MapPin /><span className="hidden sm:inline">{batchEditLabel(caps)}</span></Button> : null}
              {caps.adjust ? <Button variant="ghost" size="sm" onClick={() => adjust(b)} aria-label={`Adjust batch ${b.batchNo}`}><SlidersHorizontal /><span className="hidden sm:inline">Adjust</span></Button> : null}
            </span>
          )}
        />
      </Panel>
      <Panel title="Medicine" className="mt-4">
        <KV
          items={[
            ['Composition', m.generic ?? '—'],
            ['Selling price', m.price === null ? '—' : rupee(m.price)],
            ['MRP (catalogue)', m.mrp === null ? '—' : rupee(m.mrp)],
            ['HSN · GST', `${m.hsnCode ?? '—'} · ${m.gstRate === null ? '—' : `${m.gstRate}%`}`],
            ['Prescription', m.rx ? 'Required' : 'Not required'],
          ]}
        />
      </Panel>
    </>
  )
}
