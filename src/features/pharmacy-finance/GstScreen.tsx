'use client'
import { useCallback, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet } from 'lucide-react'
import { EmptyState, ErrorState, PageHeader, Panel, StatusBadge } from '@/components/data/primitives'
import { SimpleTable, type SimpleColumn } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { LIVE } from '@/lib/api/config'
import { count, date } from '@/lib/format'
import { gstCsv, gstPurchases, gstSales, type GstPurchases, type GstSales, type GstView } from '@/services/pharmacy-money.service'
import { NeedsServer } from '../inventory/shared'
import { CountTabs, Kpi, KpiStrip, useUrlSync } from '../kdc-store/ui'
import { PharmacyPicker, monthLabel, paise, thisMonth, useDownload } from './ui'

type Register = 'sales' | 'purchases'
type Split = { taxablePaise: number; cgstPaise: number; sgstPaise: number; igstPaise: number }

const VIEW_LABEL: Record<GstView, string> = { documents: 'Documents', hsn: 'HSN summary', rate: 'By rate' }

const shiftMonth = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}

const taxCols = <T extends Split>(): SimpleColumn<T>[] => [
  { key: 'taxable', header: 'Taxable', align: 'right', cell: (r) => <span className="tnum">{paise(r.taxablePaise)}</span> },
  { key: 'cgst', header: 'CGST', align: 'right', hideBelow: 'md', cell: (r) => <span className="tnum text-ink-600">{paise(r.cgstPaise)}</span> },
  { key: 'sgst', header: 'SGST', align: 'right', hideBelow: 'md', cell: (r) => <span className="tnum text-ink-600">{paise(r.sgstPaise)}</span> },
  { key: 'igst', header: 'IGST', align: 'right', hideBelow: 'lg', cell: (r) => <span className="tnum text-ink-600">{paise(r.igstPaise)}</span> },
]

/**
 * Admin → Finance → Pharmacy GST: a partner pharmacy's monthly sales register (its B2C tax
 * invoices and credit notes; GSTR-1 tables 7 and 12) and purchase register (posted goods
 * receipts, ITC), with CSV downloads. reports.view.
 */
export function GstScreen({ initialPharmacy = '', initialMonth, initialRegister = 'sales', initialView = 'documents' }: { initialPharmacy?: string; initialMonth?: string; initialRegister?: Register; initialView?: GstView }) {
  const sync = useUrlSync()
  const [pharmacy, setPharmacyState] = useState(initialPharmacy)
  const [month, setMonthState] = useState(initialMonth && /^\d{4}-\d{2}$/.test(initialMonth) ? initialMonth : thisMonth())
  const [register, setRegisterState] = useState<Register>(initialRegister)
  const [view, setViewState] = useState<GstView>(initialView)
  const dl = useDownload()
  const fetcher = useCallback(() => (pharmacy ? (register === 'sales' ? gstSales(pharmacy, month) : gstPurchases(pharmacy, month)) : Promise.resolve(null)), [pharmacy, month, register])
  const res = useResource<GstSales | GstPurchases | null>(fetcher, `${pharmacy}:${month}:${register}`)

  if (!LIVE) return <><PageHeader title="Pharmacy GST registers" /><NeedsServer what="GST registers" /></>

  const setPharmacy = (v: string) => { setPharmacyState(v); sync({ pharmacy: v }) }
  const setMonth = (v: string) => { if (!/^\d{4}-\d{2}$/.test(v) || v > thisMonth()) return; setMonthState(v); sync({ month: v === thisMonth() ? null : v }) }
  const setRegister = (v: Register) => { setRegisterState(v); sync({ register: v === 'sales' ? null : v }) }
  const setView = (v: GstView) => { setViewState(v); sync({ view: v === 'documents' ? null : v }) }
  const loaded = res.data && res.data.month === month && res.data.pharmacy.code === pharmacy ? res.data : null
  const csv = () => void dl.run('csv', () => gstCsv(register, pharmacy, month, view), `GST-${register}-${pharmacy}-${month}-${view}.csv`)

  return (
    <>
      <PageHeader
        title="Pharmacy GST registers"
        description="Monthly registers per partner pharmacy, in its own GSTIN: sales (B2C tax invoices and credit notes) and purchases (posted goods receipts and input tax credit). Amounts as on the documents."
        actions={pharmacy ? <Button variant="secondary" onClick={csv} disabled={dl.busy === 'csv' || !loaded}><Download />{dl.busy === 'csv' ? 'Downloading…' : `CSV · ${VIEW_LABEL[view]}`}</Button> : undefined}
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <PharmacyPicker value={pharmacy} onChange={setPharmacy} />
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft /></Button>
          <Input type="month" value={month} max={thisMonth()} onChange={(e) => setMonth(e.target.value)} aria-label="Month" className="tnum w-40" />
          <Button variant="ghost" size="icon" aria-label="Next month" disabled={month >= thisMonth()} onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight /></Button>
        </div>
        {loaded?.pharmacy.gstin ? <span className="tnum text-caption text-ink-500">GSTIN <span className="font-medium text-ink-700">{loaded.pharmacy.gstin}</span></span> : null}
      </div>

      {!pharmacy ? (
        <Panel><EmptyState title="Choose a pharmacy" body="Registers are kept per pharmacy (its own GSTIN). Pick one to see its month." /></Panel>
      ) : res.error ? (
        <Panel><ErrorState message={res.error} onRetry={res.reload} /></Panel>
      ) : (
        <>
          <CountTabs<Register>
            label="Register"
            value={register}
            onChange={setRegister}
            tabs={[
              { key: 'sales', label: 'Sales register', count: register === 'sales' && loaded ? (loaded as GstSales).totals.invoices + (loaded as GstSales).totals.creditNotes : undefined },
              { key: 'purchases', label: 'Purchase register', count: register === 'purchases' && loaded ? (loaded as GstPurchases).totals.receipts : undefined },
            ]}
          />
          {register === 'sales' ? <SalesTotals data={loaded as GstSales | null} /> : <PurchaseTotals data={loaded as GstPurchases | null} />}
          <Panel
            title={`${monthLabel(month)} · ${register === 'sales' ? 'sales' : 'purchases'}`}
            description={view === 'documents' ? (register === 'sales' ? 'Tax invoices issued in the month, and credit notes (negative).' : 'Goods receipts posted in the month.') : view === 'hsn' ? 'Net quantity and tax per HSN code and rate (GSTR-1 table 12).' : register === 'sales' ? 'By place of supply and rate (B2C small, GSTR-1 table 7).' : 'By GST rate.'}
            actions={
              <div className="flex rounded-chip bg-ink-50 p-0.5" role="tablist" aria-label="View">
                {(Object.keys(VIEW_LABEL) as GstView[]).map((v) => (
                  <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`rounded-[6px] px-2.5 py-1 text-caption font-medium ${view === v ? 'bg-white text-ink-900 shadow-tile' : 'text-ink-500 hover:text-ink-800'}`}>{VIEW_LABEL[v]}</button>
                ))}
              </div>
            }
            flush
          >
            {register === 'sales' ? <SalesTable data={loaded as GstSales | null} view={view} /> : <PurchaseTable data={loaded as GstPurchases | null} view={view} />}
          </Panel>
        </>
      )}
    </>
  )
}

function SalesTotals({ data }: { data: GstSales | null }) {
  const t = data?.totals
  return (
    <KpiStrip cols={5} loading={!t}>
      {t ? (
        <>
          <Kpi label="Invoices" value={count(t.invoices)} hint={paise(t.invoiceValuePaise)} icon={FileSpreadsheet} />
          <Kpi label="Credit notes" value={count(t.creditNotes)} hint={t.creditNoteValuePaise ? `−${paise(Math.abs(t.creditNoteValuePaise))}` : '—'} tone={t.creditNotes ? 'warn' : 'default'} />
          <Kpi label="Taxable value" value={paise(t.taxablePaise)} hint="medicines, net of credit notes" />
          <Kpi label="Tax" value={paise(t.cgstPaise + t.sgstPaise + t.igstPaise)} hint={`CGST ${paise(t.cgstPaise)} · SGST ${paise(t.sgstPaise)}${t.igstPaise ? ` · IGST ${paise(t.igstPaise)}` : ''}`} />
          <Kpi label="Net value" value={paise(t.netValuePaise)} hint="delivery fees included" />
        </>
      ) : null}
    </KpiStrip>
  )
}

function PurchaseTotals({ data }: { data: GstPurchases | null }) {
  const t = data?.totals
  return (
    <KpiStrip cols={5} loading={!t}>
      {t ? (
        <>
          <Kpi label="Receipts" value={count(t.receipts)} icon={FileSpreadsheet} />
          <Kpi label="Taxable value" value={paise(t.taxablePaise)} />
          <Kpi label="Tax" value={paise(t.cgstPaise + t.sgstPaise + t.igstPaise)} hint={`CGST ${paise(t.cgstPaise)} · SGST ${paise(t.sgstPaise)}${t.igstPaise ? ` · IGST ${paise(t.igstPaise)}` : ''}`} />
          <Kpi label="Total" value={paise(t.totalPaise)} />
          <Kpi label="ITC eligible" value={paise(t.itcPaise)} hint="suppliers with a GSTIN" tone="good" />
        </>
      ) : null}
    </KpiStrip>
  )
}

function SalesTable({ data, view }: { data: GstSales | null; view: GstView }) {
  const rows = data ? (view === 'documents' ? data.documents : view === 'hsn' ? data.byHsn : data.byRate) : null
  if (view === 'documents') {
    return (
      <SimpleTable
        rows={rows as GstSales['documents'] | null}
        loading={!data}
        rowKey={(d) => `${d.type}:${d.number}`}
        caption="Sales documents"
        emptyTitle="No invoices or credit notes this month"
        columns={[
          { key: 'number', header: 'Document', cell: (d) => <div><div className="tnum font-medium text-ink-800">{d.number}</div><div className="text-caption text-ink-400">{d.type === 'credit_note' ? <>Credit note{d.against ? ` against ${d.against}` : ''}</> : d.orderCode}</div></div> },
          { key: 'type', header: 'Type', hideBelow: 'sm', cell: (d) => <StatusBadge label={d.type === 'invoice' ? 'Invoice' : 'Credit note'} tone={d.type === 'invoice' ? 'info' : 'pending'} /> },
          { key: 'date', header: 'Date', cell: (d) => <span className="tnum whitespace-nowrap">{date(d.date)}</span> },
          { key: 'pos', header: 'Place of supply', hideBelow: 'lg', cell: (d) => <span>{d.placeOfSupply ?? '—'} <span className="text-caption text-ink-400">{d.supply === 'inter' ? 'inter-state' : 'intra-state'}</span></span> },
          ...taxCols<GstSales['documents'][number]>(),
          { key: 'total', header: 'Value', align: 'right', cell: (d) => <span className="tnum font-medium">{paise(d.totalPaise)}</span> },
        ]}
      />
    )
  }
  if (view === 'hsn') {
    return (
      <SimpleTable
        rows={rows as GstSales['byHsn'] | null}
        loading={!data}
        rowKey={(r) => `${r.hsnCode}:${r.gstRate}`}
        caption="HSN summary"
        emptyTitle="Nothing to summarise"
        columns={[
          { key: 'hsn', header: 'HSN', cell: (r) => <span className="tnum font-medium">{r.hsnCode ?? '—'}</span> },
          { key: 'rate', header: 'Rate', align: 'right', cell: (r) => <span className="tnum">{r.gstRate}%</span> },
          { key: 'qty', header: 'Net qty', align: 'right', cell: (r) => <span className="tnum">{count(r.qty)}</span> },
          ...taxCols<GstSales['byHsn'][number]>(),
        ]}
      />
    )
  }
  return (
    <SimpleTable
      rows={rows as GstSales['byRate'] | null}
      loading={!data}
      rowKey={(r) => `${r.placeOfSupply}:${r.supply}:${r.gstRate}`}
      caption="By place of supply and rate"
      emptyTitle="Nothing to summarise"
      columns={[
        { key: 'pos', header: 'Place of supply', cell: (r) => <span>{r.placeOfSupply ?? '—'} <span className="text-caption text-ink-400">{r.supply === 'inter' ? 'inter-state' : 'intra-state'}</span></span> },
        { key: 'rate', header: 'Rate', align: 'right', cell: (r) => <span className="tnum">{r.gstRate}%</span> },
        ...taxCols<GstSales['byRate'][number]>(),
      ]}
    />
  )
}

function PurchaseTable({ data, view }: { data: GstPurchases | null; view: GstView }) {
  if (view === 'documents') {
    return (
      <SimpleTable
        rows={data?.documents ?? null}
        loading={!data}
        rowKey={(d) => d.receiptCode}
        caption="Purchase documents"
        emptyTitle="No receipts posted this month"
        columns={[
          { key: 'supplier', header: 'Supplier', cell: (d) => <div className="min-w-0"><div className="truncate font-medium text-ink-800">{d.supplierName ?? '—'}</div><div className="tnum text-caption text-ink-400">{d.supplierGstin ?? 'No GSTIN'}</div></div> },
          { key: 'invoice', header: 'Supplier invoice', hideBelow: 'md', cell: (d) => <div><div className="tnum">{d.supplierInvoiceNo ?? '—'}</div><div className="text-caption text-ink-400">{d.supplierInvoiceDate ? date(d.supplierInvoiceDate) : ''}</div></div> },
          { key: 'receipt', header: 'Receipt', hideBelow: 'lg', cell: (d) => <div><div className="tnum">{d.receiptCode}</div><div className="text-caption text-ink-400">{[date(d.postedOn), d.purchaseOrderCode].filter(Boolean).join(' · ')}</div></div> },
          ...taxCols<GstPurchases['documents'][number]>(),
          { key: 'total', header: 'Total', align: 'right', cell: (d) => <span className="tnum font-medium">{paise(d.totalPaise)}</span> },
          { key: 'itc', header: 'ITC', cell: (d) => <StatusBadge label={d.itcEligible ? 'Eligible' : 'No GSTIN'} tone={d.itcEligible ? 'success' : 'neutral'} /> },
        ]}
      />
    )
  }
  if (view === 'hsn') {
    return (
      <SimpleTable
        rows={data?.byHsn ?? null}
        loading={!data}
        rowKey={(r) => `${r.hsnCode}:${r.gstRate}`}
        caption="HSN summary"
        emptyTitle="Nothing to summarise"
        columns={[
          { key: 'hsn', header: 'HSN', cell: (r) => <span className="tnum font-medium">{r.hsnCode ?? '—'}</span> },
          { key: 'rate', header: 'Rate', align: 'right', cell: (r) => <span className="tnum">{r.gstRate}%</span> },
          { key: 'qty', header: 'Qty', align: 'right', cell: (r) => <span className="tnum">{count(r.qty)}</span> },
          ...taxCols<GstPurchases['byHsn'][number]>(),
        ]}
      />
    )
  }
  return (
    <SimpleTable
      rows={data?.byRate ?? null}
      loading={!data}
      rowKey={(r) => String(r.gstRate)}
      caption="By rate"
      emptyTitle="Nothing to summarise"
      columns={[{ key: 'rate', header: 'Rate', cell: (r) => <span className="tnum font-medium">{r.gstRate}%</span> }, ...taxCols<GstPurchases['byRate'][number]>()]}
    />
  )
}
