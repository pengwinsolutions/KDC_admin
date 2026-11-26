'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { ArrowLeft, Ban, Copy, Download, PackageCheck, Pencil, Send, XCircle } from 'lucide-react'
import { ErrorState, KV, PageHeader, Panel, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { count, date, dateTime, rupee } from '@/lib/format'
import { PO_STATUS_LABEL, PO_TONE, type PoLine, type PoStatus, type PurchaseOrder } from '@/services/portal/store'
import { RECEIPT_TONE } from '../pharmacy-portal/ReceiptsScreen'
import { useStoreCaps, useStoreScope } from '../pharmacy-portal/store-scope'
import { useInFlight } from './in-flight'
import { poAbilities, poActions, poKey } from './po-actions'
import { Progress } from './progress'

const inr2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const rupee2 = (n: number) => `₹${inr2.format(n)}`
const label = (s: string | null) => (s ? (PO_STATUS_LABEL[s as PoStatus] ?? s) : 'Created')

export function PurchaseOrderScreen({ code }: { code: string }) {
  const router = useRouter()
  const { href, kind, purchasing } = useStoreScope()
  const caps = useStoreCaps()
  const fetchPo = useCallback(() => purchasing.getPurchaseOrder(code), [code, purchasing])
  const res = useResource(fetchPo, code)
  const [updated, setUpdated] = useState<PurchaseOrder | null>(null)
  const po = updated && updated.code === res.data?.code ? updated : res.data
  const actions = poActions({ go: (p) => router.push(p), done: setUpdated, href, api: purchasing })
  const receiving = useInFlight(poKey('receive', code))
  const duplicating = useInFlight(poKey('duplicate', code))
  const downloading = useInFlight(poKey('pdf', code))

  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!po) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  const can = poAbilities(po, caps)
  const ordered = po.lines.reduce((t, l) => t + l.qtyOrdered, 0)
  const got = po.lines.reduce((t, l) => t + Math.min(l.qtyReceived, l.qtyOrdered), 0)
  const outstanding = po.lines.reduce((t, l) => t + l.outstanding, 0)
  // The server reports 0 outstanding once a PO is closed or cancelled; what was never delivered:
  const shortfall = po.lines.reduce((t, l) => t + Math.max(0, l.qtyOrdered - l.qtyReceived), 0)
  // PO rates and totals: KDC+ Store pharmacy.edit and up, partners inventory.costs (else the server sends null).
  const showMoney = caps.poMoney
  const value = showMoney ? po.totals : null
  const receivedValue = showMoney ? po.receivedValue : null
  const closedNote = po.status === 'closed' ? po.closeReason : po.status === 'cancelled' ? po.cancelReason : null

  return (
    <>
      <Link href={href('/purchase-orders')} className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
        <ArrowLeft className="size-3.5" />
        Purchase orders
      </Link>
      <PageHeader
        title={po.code}
        description={[po.supplier?.name, po.orderDate ? `ordered ${date(po.orderDate)}` : 'not ordered yet', po.expectedDate ? `expected ${date(po.expectedDate)}` : null].filter(Boolean).join(' · ')}
        actions={
          <>
            <StatusBadge label={label(po.status)} tone={PO_TONE[po.status] ?? 'neutral'} />
            {can.cancel ? <Button variant="destructive-soft" onClick={() => actions.cancel(po)}><Ban />Cancel</Button> : null}
            {can.close ? <Button variant="destructive-soft" onClick={() => actions.close(po)}><XCircle />Close short</Button> : null}
            {can.pdf ? <Button variant="secondary" onClick={() => void actions.pdf(po)} disabled={downloading}><Download />{downloading ? 'Downloading…' : 'PDF'}</Button> : null}
            {can.duplicate ? <Button variant="secondary" onClick={() => void actions.duplicate(po)} disabled={duplicating}><Copy />{duplicating ? 'Copying…' : 'Duplicate'}</Button> : null}
            {can.edit ? <Button variant="secondary" asChild><Link href={href(`/purchase-orders/${encodeURIComponent(po.code)}/edit`)}><Pencil />Edit draft</Link></Button> : null}
            {can.order ? <Button onClick={() => actions.order(po)}><Send />Place order</Button> : null}
            {can.receive ? <Button variant="success" onClick={() => void actions.receive(po)} disabled={receiving}><PackageCheck />{receiving ? 'Starting…' : 'Receive'}</Button> : null}
          </>
        }
      />
      {po.status === 'draft' && !caps.poApprove && caps.poEdit ? <p className="mb-4 rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700" role="status">A draft. Someone with approval rights ({kind === 'admin' ? 'pharmacy.approve' : 'purchasing.approve'}) places the order.</p> : null}
      {closedNote ? <p className="mb-4 rounded-chip bg-ink-50 px-3 py-2 text-body-sm text-ink-600" role="status">{po.status === 'closed' ? 'Closed short' : 'Cancelled'}: {closedNote}</p> : null}

      <StatRow count={value ? (receivedValue && po.status !== 'draft' ? 5 : 4) : 3}>
        <StatTile label="Ordered" value={`${count(ordered)} packs`} hint={`${count(po.lines.length)} lines`} />
        <StatTile label="Received" value={`${count(got)} packs`} hint={ordered ? `${Math.round((got / ordered) * 100)}%` : undefined} />
        <StatTile label="Outstanding" value={`${count(outstanding)} packs`} alert={outstanding > 0 && (po.status === 'ordered' || po.status === 'partially_received')} hint={po.status === 'closed' && shortfall ? `${count(shortfall)} no longer expected` : undefined} />
        {value ? <StatTile label={po.status === 'draft' ? 'Total (draft)' : 'Ordered value'} value={rupee(value.total)} hint={`At ordered rates · taxable ${rupee(value.taxable)} + GST ${rupee(value.gst)}`} /> : null}
        {value && receivedValue && po.status !== 'draft' ? <StatTile label="Received value" value={rupee(receivedValue.total)} hint={`Posted receipts · taxable ${rupee(receivedValue.taxable)} + GST ${rupee(receivedValue.gst)}${po.status === 'closed' && receivedValue.total < value.total ? ` · ${rupee(value.total - receivedValue.total)} less than ordered` : ''}`} /> : null}
      </StatRow>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <Panel title={`Lines (${count(po.lines.length)})`} description="Quantities in packs; free packs don’t count towards what was ordered. Line values are after discount, before GST." flush>
            <PoLinesTable lines={po.lines} showMoney={showMoney} />
            {value ? (
              <dl className="tnum flex flex-wrap justify-end gap-x-8 gap-y-2 border-t border-ink-50 px-4 py-3 text-body-sm" aria-label="Totals at ordered rates">
                <div><dt className="text-caption text-ink-400">Taxable value</dt><dd className="font-medium text-ink-800">{rupee2(value.taxable)}</dd></div>
                <div><dt className="text-caption text-ink-400">GST</dt><dd className="font-medium text-ink-800">{rupee2(value.gst)}</dd></div>
                <div><dt className="text-caption text-ink-400">Ordered total</dt><dd className="font-display text-title-sm text-ink-900">{rupee2(value.total)}</dd></div>
                {receivedValue && po.status !== 'draft' ? <div><dt className="text-caption text-ink-400">Received total</dt><dd className="font-display text-title-sm text-ink-900">{rupee2(receivedValue.total)}</dd></div> : null}
              </dl>
            ) : null}
          </Panel>
          <Panel title="Receipts" description="Goods received against this PO." flush>
            <SimpleTable
              rows={po.receipts}
              rowKey={(r) => r.code}
              href={(r) => href(`/receipts/${encodeURIComponent(r.code)}`)}
              caption={`Receipts against ${po.code}`}
              emptyTitle="Nothing received yet"
              emptyBody={can.receive ? 'Use Receive to start a receipt with the outstanding lines.' : undefined}
              columns={[
                { key: 'code', header: 'Receipt', cell: (r) => <span className="tnum whitespace-nowrap">{r.code}</span> },
                { key: 'inv', header: 'Supplier invoice', hideBelow: 'sm', cell: (r) => <span className="tnum">{r.supplierInvoiceNo ?? '—'}</span> },
                { key: 'posted', header: 'Posted / created', cell: (r) => <span className="whitespace-nowrap">{dateTime(r.postedAt ?? r.createdAt)}</span> },
                { key: 'status', header: 'Status', cell: (r) => <StatusBadge label={r.status === 'posted' ? 'Posted' : r.status === 'draft' ? 'Draft' : 'Cancelled'} tone={RECEIPT_TONE[r.status as keyof typeof RECEIPT_TONE] ?? 'neutral'} /> },
              ]}
            />
          </Panel>
        </div>
        <div className="min-w-0 space-y-4">
          <Panel title="Supplier">
            {po.supplier ? (
              <KV
                items={[
                  ['Name', <Link key="s" href={href(`/suppliers/${encodeURIComponent(po.supplier.code)}`)} className="text-brand-700 hover:underline">{po.supplier.name}</Link>],
                  ['GSTIN', po.supplier.gstin ?? '—'],
                  ['Phone', po.supplier.phone ?? '—'],
                  ['Email', po.supplier.email ?? '—'],
                  ['Raised', [dateTime(po.createdAt), po.createdBy].filter((x) => x && x !== '—').join(' · ') || '—'],
                  ...(po.orderedAt ? ([['Ordered', [dateTime(po.orderedAt), po.orderedBy].filter((x) => x && x !== '—').join(' · ')]] as [string, string][]) : []),
                ]}
              />
            ) : (
              <p className="text-body-sm text-ink-500">—</p>
            )}
            {po.notes ? <p className="mt-3 rounded-chip bg-ink-50 px-3 py-2 text-body-sm whitespace-pre-line text-ink-600">{po.notes}</p> : null}
          </Panel>
          <Panel title="Timeline">
            {po.events.length ? (
              <ol className="relative space-y-3 border-l border-ink-100 pl-4" aria-label={`History of ${po.code}`}>
                {po.events.map((e, i) => (
                  <li key={i} className="relative">
                    <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full bg-brand-500 ring-2 ring-white" aria-hidden />
                    <div className="text-body-sm text-ink-800">
                      {e.from ? <>{label(e.from)} → </> : null}
                      <span className="font-medium">{label(e.to)}</span>
                    </div>
                    <div className="text-caption text-ink-400">{[dateTime(e.at), e.actorName].filter((x) => x && x !== '—').join(' · ')}</div>
                    {e.note ? <div className="text-caption text-ink-600">{e.note}</div> : null}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-body-sm text-ink-500">No history yet.</p>
            )}
          </Panel>
        </div>
      </div>
    </>
  )
}

function PoLinesTable({ lines, showMoney }: { lines: PoLine[]; showMoney: boolean }) {
  return (
    <div className="scrollbar-thin relative overflow-x-auto">
      <table className="w-full min-w-[640px] text-body-sm">
        <caption className="sr-only">Purchase order lines</caption>
        <thead>
          <tr className="border-b border-ink-50 text-left text-caption text-ink-400">
            <th scope="col" className="py-2 pl-4 font-medium">Medicine</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Ordered</th>
            <th scope="col" className="px-3 py-2 font-medium">Received</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Free (received / expected)</th>
            {showMoney ? (
              <>
                <th scope="col" className="px-3 py-2 text-right font-medium">Rate</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Disc.</th>
              </>
            ) : null}
            <th scope="col" className="px-3 py-2 text-right font-medium">GST</th>
            {showMoney ? <th scope="col" className="py-2 pr-4 text-right font-medium">Taxable</th> : null}
          </tr>
        </thead>
        <tbody className="tnum divide-y divide-ink-50">
          {lines.map((l) => (
            <tr key={l.id || l.lineNo}>
              <td className="py-2 pl-4">
                <div className="font-medium text-ink-800">{l.name || l.medicineCode}</div>
                <div className="text-micro text-ink-400">{[l.pack, l.medicineCode, l.mrpExpected ? `MRP ${rupee2(l.mrpExpected)}` : null].filter(Boolean).join(' · ')}</div>
              </td>
              <td className="px-3 py-2 text-right">{count(l.qtyOrdered)}</td>
              <td className="px-3 py-2">
                <div className="min-w-[110px]">
                  <div className="text-caption text-ink-500">{count(l.qtyReceived)} received{l.outstanding ? <> · <span className="font-medium text-caution-700">{count(l.outstanding)} due</span></> : null}</div>
                  <Progress value={l.qtyReceived} max={l.qtyOrdered} label={`${l.name || l.medicineCode}: ${l.qtyReceived} of ${l.qtyOrdered} received`} />
                </div>
              </td>
              <td className="px-3 py-2 text-right">{l.freeQtyExpected || l.freeQtyReceived ? <span title={`${l.freeQtyReceived} of ${l.freeQtyExpected} free packs received`}>{count(l.freeQtyReceived)} / {count(l.freeQtyExpected)}</span> : '—'}</td>
              {showMoney ? (
                <>
                  <td className="px-3 py-2 text-right">{l.purchaseRate === null ? '—' : rupee2(l.purchaseRate)}</td>
                  <td className="px-3 py-2 text-right">{l.discountPct ? `${l.discountPct}%` : '—'}</td>
                </>
              ) : null}
              <td className="px-3 py-2 text-right">{l.gstRate}%</td>
              {showMoney ? <td className="py-2 pr-4 text-right font-medium">{l.amount === null ? '—' : rupee2(l.amount)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
