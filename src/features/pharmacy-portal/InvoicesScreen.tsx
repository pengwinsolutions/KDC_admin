'use client'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { Download, Eye, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader, PersonCell } from '@/components/data/primitives'
import { errorText } from '@/lib/api/errors'
import { count, dateTime } from '@/lib/format'
import { downloadDocument, downloadInvoicesCsv, listInvoices, printDocument, type InvoiceTotals, type PharmacyInvoiceRow } from '@/services/portal/documents'
import type { ListParams } from '@/types'
import { TotalsBar } from '../kdc-store/ui'
import { useCan } from './wave5-ui'

/** Invoice amounts to the paisa ("₹1,234.50"), unlike the rounded list totals elsewhere. */
const inr = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const money = (n: number) => `${n < 0 ? '−' : ''}₹${inr.format(Math.abs(n))}`

const filters: FilterDef[] = [
  { key: 'from', label: 'Invoiced from', type: 'date', options: [] },
  { key: 'to', label: 'Invoiced to', type: 'date', options: [] },
]

const run = (task: () => Promise<void>) => task().catch((e) => toast.error(errorText(e)))

/** Billing → Invoices: the pharmacy's own tax invoices (issued at delivery), with GST split, PDFs and a CSV for filing. */
export function PharmacyInvoicesScreen() {
  const router = useRouter()
  // Exporting the register (the GST filing file) needs billing.edit; seeing and printing invoices needs billing.view.
  const { can } = useCan()
  const [totals, setTotals] = useState<InvoiceTotals | null>(null)
  const fetcher = useCallback(async (p: ListParams) => {
    const page = await listInvoices(p)
    setTotals(page.totals)
    return page
  }, [])

  const columns: Column<PharmacyInvoiceRow>[] = [
    { key: 'number', header: 'Invoice', hideable: false, cell: (r) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{r.number}</span> },
    { key: 'issuedAt', header: 'Date', cell: (r) => <span className="tnum whitespace-nowrap">{dateTime(r.issuedAt)}</span> },
    { key: 'orderCode', header: 'Order', hideBelow: 'xl', cell: (r) => <span className="tnum whitespace-nowrap text-ink-500">{r.orderCode}</span> },
    { key: 'patient', header: 'Patient', cell: (r) => <PersonCell name={r.patient.name} sub={r.patient.code || undefined} /> },
    { key: 'taxable', header: 'Taxable', align: 'right', hideBelow: 'md', cell: (r) => money(r.taxable) },
    { key: 'tax', header: 'GST', align: 'right', hideBelow: 'md', cell: (r) => <span title={r.supply === 'inter' ? `IGST ${money(r.igst)}` : `CGST ${money(r.cgst)} + SGST ${money(r.sgst)}`}>{money(r.tax)}</span> },
    { key: 'total', header: 'Total', align: 'right', cell: (r) => <span className="font-medium text-ink-800">{money(r.total)}</span> },
    { key: 'refunded', header: 'Refunded', align: 'right', hideBelow: 'xl', defaultHidden: true, cell: (r) => (r.refunded ? money(r.refunded) : <span className="text-ink-300">—</span>) },
    { key: 'payment', header: 'Payment', hideBelow: '2xl', cell: (r) => r.paidVia ?? (r.paymentMethod === 'cod' ? 'Cash on delivery' : 'Online') },
  ]

  const actions = (r: PharmacyInvoiceRow): RowAction[] => [
    { label: 'Print invoice', icon: Printer, onSelect: () => void run(() => printDocument('/pharmacy-portal', r.orderCode, 'invoice')) },
    { label: 'Download PDF', icon: Download, onSelect: () => void run(() => downloadDocument('/pharmacy-portal', r.orderCode, 'invoice')) },
    { label: 'Open order', icon: Eye, onSelect: () => router.push(`/pharmacy-portal/orders/${encodeURIComponent(r.orderCode)}`) },
  ]

  return (
    <>
      <PageHeader title="Invoices" description="Tax invoices your store issued for delivered orders, in your own series. Download one, or export the period for GST filing." />
      <DataTable
        fetcher={fetcher}
        columns={columns}
        rowKey={(r) => r.number}
        filters={filters}
        searchPlaceholder="Search invoice, order or patient"
        actions={actions}
        prefsKey="portal-invoices"
        onExport={can('billing.edit') ? (p) => downloadInvoicesCsv(p) : undefined}
        exportLabel="Export CSV"
        emptyTitle="No invoices"
        emptyBody="An invoice is issued when an order is delivered."
      />
      {totals && totals.invoices ? (
        <TotalsBar
          label={`${count(totals.invoices)} invoice${totals.invoices === 1 ? '' : 's'}`}
          items={[
            { label: 'Taxable value', value: money(totals.taxable) },
            { label: 'GST', value: money(totals.tax) },
            { label: 'Invoice total', value: money(totals.total), strong: true },
          ]}
        />
      ) : null}
    </>
  )
}
