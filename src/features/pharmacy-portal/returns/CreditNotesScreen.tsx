'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { ArrowLeft, Download, Eye, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader } from '@/components/data/primitives'
import { errorText } from '@/lib/api/errors'
import { count, dateTime } from '@/lib/format'
import { downloadCreditNote, listCreditNotes, openCreditNote, paise, type CreditNoteRow } from '@/services/portal/returns'
import type { ListParams } from '@/types'
import { TotalsBar } from '../../kdc-store/ui'
import { NoAccess, useCan } from '../wave5-ui'

const filters: FilterDef[] = [
  { key: 'from', label: 'Issued from', type: 'date', options: [] },
  { key: 'to', label: 'Issued to', type: 'date', options: [] },
]

const rupees = (p: number) => (p / 100).toFixed(2)

const columns: Column<CreditNoteRow>[] = [
  { key: 'number', header: 'Credit note', hideable: false, cell: (r) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{r.number}</span>, csv: (r) => r.number },
  { key: 'issuedAt', header: 'Date', cell: (r) => <span className="tnum whitespace-nowrap">{dateTime(r.issuedAt)}</span>, csv: (r) => r.issuedAt },
  { key: 'invoice', header: 'Against invoice', hideBelow: 'lg', cell: (r) => <span className="tnum whitespace-nowrap text-ink-500">{r.invoiceNumber ?? '—'}</span>, csv: (r) => r.invoiceNumber ?? '' },
  { key: 'order', header: 'Order', hideBelow: 'xl', cell: (r) => <span className="tnum whitespace-nowrap text-ink-500">{r.orderCode}</span>, csv: (r) => r.orderCode },
  { key: 'return', header: 'Return', hideBelow: '2xl', cell: (r) => <span className="tnum whitespace-nowrap text-ink-500">{r.returnCode}</span>, csv: (r) => r.returnCode },
  { key: 'pos', header: 'Place of supply', csvOnly: true, cell: () => null, csv: (r) => `${r.placeOfSupply ?? ''} (${r.supply === 'inter' ? 'inter-state' : 'intra-state'})` },
  { key: 'taxable', header: 'Taxable', align: 'right', hideBelow: 'md', cell: (r) => paise(r.taxablePaise), csv: (r) => rupees(r.taxablePaise) },
  { key: 'cgst', header: 'CGST', csvOnly: true, cell: () => null, csv: (r) => rupees(r.cgstPaise) },
  { key: 'sgst', header: 'SGST', csvOnly: true, cell: () => null, csv: (r) => rupees(r.sgstPaise) },
  { key: 'igst', header: 'IGST', csvOnly: true, cell: () => null, csv: (r) => rupees(r.igstPaise) },
  { key: 'tax', header: 'GST', align: 'right', hideBelow: 'md', cell: (r) => <span title={r.supply === 'inter' ? `IGST ${paise(r.igstPaise)}` : `CGST ${paise(r.cgstPaise)} + SGST ${paise(r.sgstPaise)}`}>{paise(r.taxPaise)}</span>, csv: (r) => rupees(r.taxPaise) },
  { key: 'total', header: 'Total', align: 'right', cell: (r) => <span className="font-medium text-ink-800">{paise(r.totalPaise)}</span>, csv: (r) => rupees(r.totalPaise) },
  { key: 'reason', header: 'Reason', hideBelow: '2xl', defaultHidden: true, cell: (r) => r.reason ?? '—', csv: (r) => r.reason ?? '' },
]

/** Billing → Credit notes: GST credit notes issued for received returns, in the store's own series, with a CSV for filing. */
export function PharmacyCreditNotesScreen() {
  const router = useRouter()
  const { ready, can } = useCan()
  const [shown, setShown] = useState<{ n: number; partial: boolean; taxable: number; tax: number; total: number } | null>(null)
  const fetcher = useCallback(async (p: ListParams) => {
    const page = await listCreditNotes(p)
    // The register has no server totals: sum the page on screen (all rows when exporting).
    if (p.pageSize <= 100) setShown({ n: page.total, partial: page.rows.length < page.total, taxable: page.rows.reduce((t, r) => t + r.taxablePaise, 0), tax: page.rows.reduce((t, r) => t + r.taxPaise, 0), total: page.rows.reduce((t, r) => t + r.totalPaise, 0) })
    return page
  }, [])
  const run = (fn: () => Promise<void>) => fn().catch((e) => toast.error(errorText(e)))
  const actions = (r: CreditNoteRow): RowAction[] => [
    { label: 'Print', icon: Printer, onSelect: () => void run(() => openCreditNote(r.returnCode)) },
    { label: 'Download PDF', icon: Download, onSelect: () => void run(() => downloadCreditNote(r.returnCode, r.number)) },
    ...(can('returns.view') ? [{ label: 'Open return', icon: Eye, onSelect: () => router.push(`/pharmacy-portal/returns/${encodeURIComponent(r.returnCode)}`) }] : []),
  ]

  if (ready && !can('billing.view')) return <><PageHeader title="Credit notes" /><NoAccess what="credit notes" /></>
  return (
    <>
      {can('returns.view') ? (
        <Link href="/pharmacy-portal/returns" className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
          <ArrowLeft className="size-3.5" />
          Returns
        </Link>
      ) : null}
      <PageHeader title="Credit notes" description="Issued against your tax invoices when returned packs are received. They reduce your GST sales for the month." />
      <DataTable
        fetcher={fetcher}
        columns={columns}
        rowKey={(r) => r.number}
        filters={filters}
        searchPlaceholder="Search credit note, invoice or order"
        actions={actions}
        prefsKey="portal-credit-notes"
        exportName="kdc-credit-notes"
        emptyTitle="No credit notes"
        emptyBody="A credit note is issued when a return is received."
      />
      {shown && shown.n ? (
        <TotalsBar
          label={`${count(shown.n)} credit note${shown.n === 1 ? '' : 's'}${shown.partial ? ' · totals of this page' : ''}`}
          items={[
            { label: 'Taxable value', value: paise(shown.taxable) },
            { label: 'GST', value: paise(shown.tax) },
            { label: 'Credited', value: paise(shown.total), strong: true },
          ]}
        />
      ) : null}
    </>
  )
}
