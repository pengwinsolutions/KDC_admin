/**
 * The pharmacy's own documents for an order (tax invoice, packing slip,
 * dispensing labels) and its invoice register, on the KDC+ backend:
 * - the partner portal: `/pharmacy-portal/orders/:code/{invoice.pdf,packing-slip.pdf,label.pdf}`, `/pharmacy-portal/invoices(.csv)`;
 * - KDC+ operations (the KDC+ Store screens): `/admin/pharmacy/orders/:code/…` (pharmacy.view).
 * Live only: the demo has no pharmacy data.
 */
import { api, saveBlob } from '@/lib/api/http'
import type { ListParams, Paged } from '@/types'

export type DocumentsBase = '/pharmacy-portal' | '/admin/pharmacy'
export type OrderDocument = 'invoice' | 'packing-slip' | 'label'

export const DOCUMENT_LABEL: Record<OrderDocument, string> = { invoice: 'Tax invoice', 'packing-slip': 'Packing slip', label: 'Dispensing labels' }

const FILE_PREFIX: Record<OrderDocument, string> = { invoice: 'Tax-invoice', 'packing-slip': 'Packing-slip', label: 'Labels' }

const docPath = (base: DocumentsBase, code: string, doc: OrderDocument) => `${base}/orders/${encodeURIComponent(code)}/${doc}.pdf`

/** The PDF as a Blob with the server's file name. */
export function fetchDocument(base: DocumentsBase, code: string, doc: OrderDocument) {
  return api.file(docPath(base, code, doc))
}

export async function downloadDocument(base: DocumentsBase, code: string, doc: OrderDocument) {
  const { blob, name } = await fetchDocument(base, code, doc)
  // The server's name when CORS lets the panel read it; otherwise the same shape.
  saveBlob(blob, name ?? `${FILE_PREFIX[doc]}-${code}.pdf`)
}

/**
 * Opens a PDF from the API (`path`) in a new tab to print from the browser's viewer. The tab
 * is opened before the download (still inside the click, so it isn't blocked as a pop-up) and
 * pointed at the file once it arrives; on failure it closes and the error is thrown.
 */
export async function printPdf(path: string, title: string) {
  const tab = window.open('', '_blank')
  if (tab) tab.opener = null // the new tab can't reach back into this one
  if (tab) {
    tab.document.title = title
    tab.document.body.style.cssText = 'font: 14px system-ui, sans-serif; color: #475569; padding: 32px'
    tab.document.body.textContent = `Preparing ${title}…`
  }
  try {
    const { blob } = await api.file(path)
    const url = URL.createObjectURL(blob)
    if (tab && !tab.closed) tab.location.href = url
    else window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    tab?.close()
    throw e
  }
}

export function printDocument(base: DocumentsBase, code: string, doc: OrderDocument) {
  return printPdf(docPath(base, code, doc), `${DOCUMENT_LABEL[doc]} ${code}`)
}

/* ---------------------------------------------------------------- invoice register */

export interface PharmacyInvoiceRow {
  number: string
  issuedAt: string
  orderCode: string
  patient: { name: string; code: string }
  placeOfSupply: string | null
  supply: 'intra' | 'inter'
  taxable: number
  cgst: number
  sgst: number
  igst: number
  tax: number
  total: number
  refunded: number
  paymentMethod: string
  paidVia: string | null
}

export interface InvoiceTotals {
  invoices: number
  taxable: number
  tax: number
  total: number
}

const registerQuery = (p: Pick<ListParams, 'q' | 'filters'>) => ({ q: p.q?.trim().slice(0, 100) || undefined, from: p.filters?.from || undefined, to: p.filters?.to || undefined })

/** GET /pharmacy-portal/invoices?q=&from=&to=&page=&limit= (newest first), with totals over every page. */
export async function listInvoices(params: ListParams): Promise<Paged<PharmacyInvoiceRow> & { totals: InvoiceTotals }> {
  const page = await api.get<Paged<PharmacyInvoiceRow> & { totals?: Partial<InvoiceTotals> }>('/pharmacy-portal/invoices', { ...registerQuery(params), page: params.page, limit: Math.min(params.pageSize, 100) })
  const n = (v: unknown) => Number(v ?? 0)
  return {
    rows: page.rows.map((r) => ({ ...r, taxable: n(r.taxable), cgst: n(r.cgst), sgst: n(r.sgst), igst: n(r.igst), tax: n(r.tax), total: n(r.total), refunded: n(r.refunded) })),
    total: page.total,
    page: page.page,
    pageSize: page.pageSize,
    totals: { invoices: n(page.totals?.invoices ?? page.total), taxable: n(page.totals?.taxable), tax: n(page.totals?.tax), total: n(page.totals?.total) },
  }
}

/** GET /pharmacy-portal/invoices.csv with the same search and dates (GST-split columns, up to 10,000 rows). */
export async function downloadInvoicesCsv(params: Pick<ListParams, 'q' | 'filters'>) {
  const { blob, name } = await api.file('/pharmacy-portal/invoices.csv', registerQuery(params))
  const q = registerQuery(params)
  saveBlob(blob, name ?? `Invoices${q.from || q.to ? `-${q.from ?? 'start'}_to_${q.to ?? 'today'}` : ''}.csv`)
}
