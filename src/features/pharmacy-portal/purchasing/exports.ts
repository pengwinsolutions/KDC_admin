'use client'
import { toast } from 'sonner'
import { errorText } from '@/lib/api/errors'
import { saveBlob } from '@/lib/api/http'
import { poQuery } from '@/services/portal/store'
import { purchaseOrdersCsv, supplierReturnsCsv, type ReportQuery } from '@/services/portal/stock-control'
import type { ListParams } from '@/types'

/**
 * The server's purchasing CSV reports (reports.export + purchasing.view; money columns with
 * inventory.costs). UTF-8 with BOM, formula-safe, up to 5000 rows.
 */
const strip = (q: Record<string, string | number | undefined>): ReportQuery => Object.fromEntries(Object.entries(q).filter(([k, v]) => v !== undefined && v !== '' && k !== 'page' && k !== 'limit').map(([k, v]) => [k, String(v)]))

async function download(load: () => Promise<{ blob: Blob; name: string | null }>, fallback: string) {
  try {
    const f = await load()
    saveBlob(f.blob, f.name ?? fallback)
    toast.success('Report downloaded')
  } catch (e) {
    toast.error(errorText(e))
  }
}

/** For the PO list's Export button: its tab, supplier, dates, search and sort. */
export const exportPurchaseOrders = (p: ListParams) => download(() => purchaseOrdersCsv(strip(poQuery(p))), 'purchase-orders.csv')

export const returnQuery = (p: ListParams): ReportQuery => {
  const f = p.filters ?? {}
  return strip({ status: f.status, supplier: f.supplier, reason: f.reason, from: f.from, to: f.to, q: p.q?.trim().slice(0, 100), sort: p.sort ? `${p.sort.key}:${p.sort.dir}` : undefined })
}

export const exportSupplierReturns = (p: ListParams) => download(() => supplierReturnsCsv(returnQuery(p)), 'supplier-returns.csv')

/** The Reports page: straight from a filter form. */
export const downloadPurchaseOrdersCsv = (q: ReportQuery) => download(() => purchaseOrdersCsv(strip(q)), 'purchase-orders.csv')
export const downloadSupplierReturnsCsv = (q: ReportQuery) => download(() => supplierReturnsCsv(strip(q)), 'supplier-returns.csv')
