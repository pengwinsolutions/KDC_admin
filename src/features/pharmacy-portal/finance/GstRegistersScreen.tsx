'use client'
import { useCallback, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState, PageHeader, Panel, StatusBadge } from '@/components/data/primitives'
import { SimpleTable } from '@/components/data/simple-table'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { date } from '@/lib/format'
import { downloadGstCsv, getGstPurchases, getGstSales, type GstCsvView, type GstHsnRow, type GstRateRow, type GstRegister } from '@/services/portal/finance'
import { paise } from '@/services/portal/returns'
import { CountTabs, Kpi, KpiStrip, useUrlSync } from '../../kdc-store/ui'
import { NoAccess, useCan } from '../wave5-ui'

const monthNow = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 7)
const shift = (m: string, by: number) => {
  const [y, mo] = m.split('-').map(Number)
  const d = new Date(Date.UTC(y, mo - 1 + by, 1))
  return d.toISOString().slice(0, 7)
}
const monthLabel = (m: string) => new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T00:00:00Z`))
const day = (d: string) => date(`${d}T12:00:00+05:30`)
const tax = (r: { cgstPaise: number; sgstPaise: number; igstPaise: number }) => r.cgstPaise + r.sgstPaise + r.igstPaise

function CsvButton({ register, month, view, label }: { register: GstRegister; month: string; view: GstCsvView; label: string }) {
  const { can } = useCan()
  const [busy, setBusy] = useState(false)
  if (!can('reports.export')) return null
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={busy}
      onClick={() => {
        setBusy(true)
        downloadGstCsv(register, month, view)
          .catch((e) => toast.error(errorText(e)))
          .finally(() => setBusy(false))
      }}
    >
      <Download />
      {busy ? 'Preparing…' : label}
    </Button>
  )
}

const hsnColumns = [
  { key: 'hsn', header: 'HSN', cell: (r: GstHsnRow) => <span className="tnum font-medium text-ink-800">{r.hsnCode ?? '—'}</span> },
  { key: 'rate', header: 'GST rate', align: 'right' as const, cell: (r: GstHsnRow) => `${r.gstRate}%` },
  { key: 'qty', header: 'Qty (net)', align: 'right' as const, hideBelow: 'sm' as const, cell: (r: GstHsnRow) => r.qty },
  { key: 'taxable', header: 'Taxable', align: 'right' as const, cell: (r: GstHsnRow) => paise(r.taxablePaise) },
  { key: 'cgst', header: 'CGST', align: 'right' as const, hideBelow: 'md' as const, cell: (r: GstHsnRow) => paise(r.cgstPaise) },
  { key: 'sgst', header: 'SGST', align: 'right' as const, hideBelow: 'md' as const, cell: (r: GstHsnRow) => paise(r.sgstPaise) },
  { key: 'igst', header: 'IGST', align: 'right' as const, hideBelow: 'lg' as const, cell: (r: GstHsnRow) => paise(r.igstPaise) },
]

const rateColumns = (withPlace: boolean) => [
  ...(withPlace ? [{ key: 'pos', header: 'Place of supply', cell: (r: GstRateRow) => <span>{r.placeOfSupply ?? '—'} <span className="text-caption text-ink-400">{r.supply === 'inter' ? 'inter-state' : 'intra-state'}</span></span> }] : []),
  { key: 'rate', header: 'GST rate', align: 'right' as const, cell: (r: GstRateRow) => `${r.gstRate}%` },
  { key: 'taxable', header: 'Taxable', align: 'right' as const, cell: (r: GstRateRow) => paise(r.taxablePaise) },
  { key: 'cgst', header: 'CGST', align: 'right' as const, hideBelow: 'sm' as const, cell: (r: GstRateRow) => paise(r.cgstPaise) },
  { key: 'sgst', header: 'SGST', align: 'right' as const, hideBelow: 'sm' as const, cell: (r: GstRateRow) => paise(r.sgstPaise) },
  { key: 'igst', header: 'IGST', align: 'right' as const, hideBelow: 'md' as const, cell: (r: GstRateRow) => paise(r.igstPaise) },
]

function SalesRegister({ month }: { month: string }) {
  const fetcher = useCallback(() => getGstSales(month), [month])
  const res = useResource(fetcher, month)
  const d = res.data?.month === month ? res.data : null
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  const t = d?.totals
  return (
    <>
      <KpiStrip cols={4} loading={!d}>
        {t ? (
          <>
            <Kpi label="Invoices" value={t.invoices} hint={paise(t.invoiceValuePaise)} />
            <Kpi label="Credit notes" value={t.creditNotes} hint={t.creditNotes ? paise(-t.creditNoteValuePaise) : 'None'} tone={t.creditNotes ? 'warn' : 'default'} />
            <Kpi label="Taxable value (net)" value={paise(t.taxablePaise)} hint="Medicines, after credit notes" />
            <Kpi label="Output GST" value={paise(tax(t))} hint={t.igstPaise ? `IGST ${paise(t.igstPaise)}` : `CGST ${paise(t.cgstPaise)} · SGST ${paise(t.sgstPaise)}`} />
          </>
        ) : null}
      </KpiStrip>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="By HSN" description="GSTR-1 table 12" actions={<CsvButton register="sales" month={month} view="hsn" label="HSN CSV" />} flush>
          <SimpleTable rows={d?.byHsn ?? null} loading={!d} rowKey={(r) => `${r.hsnCode}:${r.gstRate}`} columns={hsnColumns} caption="Sales by HSN" emptyTitle="No sales this month" />
        </Panel>
        <Panel title="By rate and place of supply" description="B2C (small) summary" actions={<CsvButton register="sales" month={month} view="rate" label="Rate CSV" />} flush>
          <SimpleTable rows={d?.byRate ?? null} loading={!d} rowKey={(r) => `${r.placeOfSupply}:${r.supply}:${r.gstRate}`} columns={rateColumns(true)} caption="Sales by rate" emptyTitle="No sales this month" />
        </Panel>
      </div>
      <Panel title="Documents" description="Tax invoices and credit notes issued in the month. Invoice values include the (untaxed) delivery fee." actions={<CsvButton register="sales" month={month} view="documents" label="Documents CSV" />} flush className="mt-4">
        <SimpleTable
          rows={d?.documents ?? null}
          loading={!d}
          rowKey={(r) => r.number}
          caption="Sales documents"
          emptyTitle="No invoices or credit notes this month"
          columns={[
            { key: 'number', header: 'Number', cell: (r) => <div><span className="tnum font-medium whitespace-nowrap text-ink-800">{r.number}</span>{r.against ? <div className="tnum text-caption text-ink-400">against {r.against}</div> : null}</div> },
            { key: 'type', header: 'Type', hideBelow: 'sm', cell: (r) => (r.status === 'cancelled' ? <StatusBadge label="Cancelled" tone="danger" /> : <StatusBadge label={r.type === 'invoice' ? 'Invoice' : 'Credit note'} tone={r.type === 'invoice' ? 'info' : 'pending'} />) },
            { key: 'date', header: 'Date', cell: (r) => <span className="tnum whitespace-nowrap">{day(r.date)}</span> },
            { key: 'order', header: 'Order', hideBelow: 'lg', cell: (r) => <span className="tnum text-ink-500">{r.orderCode}</span> },
            { key: 'taxable', header: 'Taxable', align: 'right', cell: (r) => paise(r.taxablePaise) },
            { key: 'tax', header: 'GST', align: 'right', hideBelow: 'md', cell: (r) => paise(tax(r)) },
            { key: 'total', header: 'Value', align: 'right', cell: (r) => <span className={r.totalPaise < 0 ? 'font-medium text-critical-700' : 'font-medium text-ink-800'}>{paise(r.totalPaise)}</span> },
          ]}
        />
      </Panel>
    </>
  )
}

function PurchasesRegister({ month }: { month: string }) {
  const fetcher = useCallback(() => getGstPurchases(month), [month])
  const res = useResource(fetcher, month)
  const d = res.data?.month === month ? res.data : null
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  const t = d?.totals
  return (
    <>
      <KpiStrip cols={4} loading={!d}>
        {t ? (
          <>
            <Kpi label="Receipts posted" value={t.receipts} hint={paise(t.totalPaise)} />
            <Kpi label="Taxable value" value={paise(t.taxablePaise)} />
            <Kpi label="Input GST" value={paise(tax(t))} hint={t.igstPaise ? `IGST ${paise(t.igstPaise)}` : `CGST ${paise(t.cgstPaise)} · SGST ${paise(t.sgstPaise)}`} />
            <Kpi label="ITC eligible" value={paise(t.itcPaise)} hint="Suppliers with a GSTIN" tone="good" />
          </>
        ) : null}
      </KpiStrip>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="By HSN" actions={<CsvButton register="purchases" month={month} view="hsn" label="HSN CSV" />} flush>
          <SimpleTable rows={d?.byHsn ?? null} loading={!d} rowKey={(r) => `${r.hsnCode}:${r.gstRate}`} columns={hsnColumns} caption="Purchases by HSN" emptyTitle="No purchases this month" />
        </Panel>
        <Panel title="By rate" actions={<CsvButton register="purchases" month={month} view="rate" label="Rate CSV" />} flush>
          <SimpleTable rows={d?.byRate ?? null} loading={!d} rowKey={(r) => `${r.gstRate}`} columns={rateColumns(false)} caption="Purchases by rate" emptyTitle="No purchases this month" />
        </Panel>
      </div>
      <Panel title="Receipts" description="Goods receipts posted in the month, including those against purchase orders." actions={<CsvButton register="purchases" month={month} view="documents" label="Receipts CSV" />} flush className="mt-4">
        <SimpleTable
          rows={d?.documents ?? null}
          loading={!d}
          rowKey={(r) => r.receiptCode}
          caption="Purchase documents"
          emptyTitle="No receipts posted this month"
          columns={[
            { key: 'supplier', header: 'Supplier', cell: (r) => <div className="min-w-0 max-w-[240px]"><div className="truncate text-ink-800">{r.supplierName}</div><div className="tnum truncate text-caption text-ink-400">{r.supplierGstin ?? 'No GSTIN'}</div></div> },
            { key: 'invoice', header: 'Supplier invoice', hideBelow: 'md', cell: (r) => <div className="tnum"><div className="text-ink-700">{r.supplierInvoiceNo ?? '—'}</div><div className="text-caption text-ink-400">{r.supplierInvoiceDate ? day(r.supplierInvoiceDate) : ''}</div></div> },
            { key: 'receipt', header: 'Receipt', hideBelow: 'lg', cell: (r) => <div className="tnum"><div className="text-ink-600">{r.receiptCode}</div><div className="text-caption text-ink-400">{r.purchaseOrderCode ? `PO ${r.purchaseOrderCode}` : `Posted ${day(r.postedOn)}`}</div></div> },
            { key: 'taxable', header: 'Taxable', align: 'right', cell: (r) => paise(r.taxablePaise) },
            { key: 'tax', header: 'GST', align: 'right', hideBelow: 'sm', cell: (r) => <span title={r.supply === 'inter' ? 'IGST' : 'CGST + SGST'}>{paise(tax(r))}</span> },
            { key: 'itc', header: 'ITC', hideBelow: 'md', cell: (r) => <StatusBadge label={r.itcEligible ? 'Eligible' : 'No GSTIN'} tone={r.itcEligible ? 'success' : 'neutral'} /> },
            { key: 'total', header: 'Total', align: 'right', cell: (r) => <span className="font-medium text-ink-800">{paise(r.totalPaise)}</span> },
          ]}
        />
      </Panel>
    </>
  )
}

/** Reports → GST registers: the month's sales (invoices less credit notes) and purchases (posted receipts) for filing GSTR-1 / GSTR-3B. */
export function PharmacyGstRegistersScreen({ initialTab = 'sales', initialMonth }: { initialTab?: GstRegister; initialMonth?: string }) {
  const { ready, can } = useCan()
  const sync = useUrlSync()
  const now = monthNow()
  const [month, setMonthState] = useState(initialMonth && initialMonth <= now ? initialMonth : now)
  const [tab, setTabState] = useState<GstRegister>(initialTab)
  const purchases = can('inventory.costs')
  const active: GstRegister = tab === 'purchases' && purchases ? 'purchases' : 'sales'
  const setMonth = (m: string) => {
    if (!/^\d{4}-\d{2}$/.test(m) || m > now) return
    setMonthState(m)
    sync({ month: m === now ? null : m })
  }
  const setTab = (t: GstRegister) => {
    setTabState(t)
    sync({ tab: t === 'sales' ? null : t })
  }

  if (ready && !can('reports.view')) return <><PageHeader title="GST registers" /><NoAccess what="reports" /></>
  return (
    <>
      <PageHeader
        title="GST registers"
        description={`${monthLabel(month)} · for GSTR-1 and GSTR-3B. Amounts to the paisa; the CSVs match these figures.`}
        actions={
          <div className="flex items-end gap-1.5">
            <Button variant="secondary" size="icon" aria-label="Previous month" onClick={() => setMonth(shift(month, -1))}><ChevronLeft /></Button>
            <div>
              <Label htmlFor="gst-month" className="sr-only">Month</Label>
              <Input id="gst-month" type="month" value={month} max={now} onChange={(e) => setMonth(e.target.value)} className="tnum w-40" />
            </div>
            <Button variant="secondary" size="icon" aria-label="Next month" disabled={month >= now} onClick={() => setMonth(shift(month, 1))}><ChevronRight /></Button>
          </div>
        }
      />
      <CountTabs<GstRegister> label="Register" value={active} onChange={setTab} tabs={[{ key: 'sales', label: 'Sales (outward)' }, ...(purchases ? [{ key: 'purchases' as const, label: 'Purchases (inward)' }] : [])]} />
      {!can('reports.export') ? (
        <p className="mb-3 flex items-center gap-2 text-caption text-ink-400"><FileSpreadsheet className="size-3.5" aria-hidden />Ask the owner for report export access to download the CSVs.</p>
      ) : null}
      {active === 'sales' ? <SalesRegister month={month} /> : <PurchasesRegister month={month} />}
    </>
  )
}
