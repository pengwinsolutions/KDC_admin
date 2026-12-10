// A supplier's bill as a spreadsheet (.xlsx or .csv) → a goods receipt: the invoice details
// above the table (supplier, GSTIN, invoice no. and date) and one line per batch. Column
// names that distributor software uses (Product, Batch, Exp, Qty, Free, PTR, Disc%, GST%,
// MRP) are recognised; medicines are matched to the catalogue on the server.
import { parseCsv } from '@/lib/csv'
import { GSTIN_STRICT as GSTIN } from '@/lib/india'
import { cellNumber, gstPercent, readXlsx, writeXlsx, XlsxError, type Cell, type WriteSheet } from '@/lib/xlsx'
import { extraColumns, extrasOf, NEW_MEDICINE_COLUMNS, type CatalogueExtras } from '../pharmacy/catalogue-import/sheet'

/** Lines one receipt takes (the server's limit). */
export const MAX_BILL_LINES = 200

export type BillColumn = 'medicineCode' | 'name' | 'pack' | 'batchNo' | 'mfgDate' | 'expiryDate' | 'qty' | 'freeQty' | 'purchaseRate' | 'discountPct' | 'gstRate' | 'mrp' | 'rackLocation'
type Kind = 'text' | 'date' | 'int' | 'money' | 'pct'

interface Column {
  key: BillColumn
  header: string
  required: boolean
  kind: Kind
  width: number
  help: string
  example: string | number
  aliases: string[]
}

export const BILL_COLUMNS: Column[] = [
  { key: 'name', header: 'Medicine name', required: true, kind: 'text', width: 32, help: 'As on the bill. Matched to the KDC+ catalogue; you choose any that don’t match.', example: 'Dolo 650 Tablet', aliases: ['medicinename', 'medicine', 'product', 'productname', 'productdescription', 'item', 'itemname', 'itemdescription', 'description', 'particulars', 'name', 'drugname', 'brandname'] },
  { key: 'medicineCode', header: 'KDC+ code', required: false, kind: 'text', width: 15, help: 'Optional. The KDC+ medicine code (KDC-MD-…); used instead of the name.', example: 'KDC-MD-7Q2M9X', aliases: ['kdccode', 'kdcpluscode', 'medicinecode', 'kdcmedicinecode'] },
  { key: 'pack', header: 'Pack', required: false, kind: 'text', width: 16, help: 'Optional. Packing or strength (“15 tab”, “10x10”): helps when names are alike.', example: 'Strip of 15', aliases: ['pack', 'packing', 'packsize', 'uom', 'unit'] },
  { key: 'batchNo', header: 'Batch no.', required: true, kind: 'text', width: 13, help: 'As printed on the pack.', example: 'DL4521', aliases: ['batchno', 'batch', 'batchnumber', 'lotno', 'lot', 'bno'] },
  { key: 'mfgDate', header: 'Mfg date', required: false, kind: 'date', width: 12, help: 'Optional. DD-MM-YYYY, or MM/YYYY (means the 1st of that month).', example: '01-06-2026', aliases: ['mfgdate', 'mfg', 'mfd', 'manufactured', 'manufacturingdate'] },
  { key: 'expiryDate', header: 'Expiry', required: true, kind: 'date', width: 12, help: 'DD-MM-YYYY, or MM/YYYY as on the pack (the end of that month).', example: '05/2028', aliases: ['expirydate', 'expiry', 'exp', 'expdate', 'expdt', 'useby'] },
  { key: 'qty', header: 'Qty', required: true, kind: 'int', width: 8, help: 'Packs billed (strips, bottles), not tablets.', example: 30, aliases: ['qty', 'quantity', 'billedqty', 'billqty', 'packs', 'qtypacks'] },
  { key: 'freeQty', header: 'Free', required: false, kind: 'int', width: 8, help: 'Optional. Free packs (scheme), not charged.', example: 3, aliases: ['free', 'freeqty', 'fqty', 'scheme', 'sch', 'schqty', 'bonus', 'freepacks'] },
  { key: 'purchaseRate', header: 'Rate (₹)', required: true, kind: 'money', width: 11, help: 'Price per pack before GST (PTR).', example: 22.5, aliases: ['rate', 'purchaserate', 'ptr', 'prate', 'purrate', 'netrate', 'cost', 'costprice', 'unitprice', 'purchaseprice'] },
  { key: 'discountPct', header: 'Disc %', required: false, kind: 'pct', width: 8, help: 'Optional. Trade discount on the line, in %.', example: 2.5, aliases: ['disc', 'discount', 'discpct', 'discountpct', 'discper', 'cd', 'tradediscount', 'td'] },
  { key: 'gstRate', header: 'GST %', required: false, kind: 'pct', width: 8, help: '0, 5, 12 or 18. Blank: the catalogue’s GST rate. CGST + SGST columns are added up.', example: 12, aliases: ['gst', 'gstpct', 'gstrate', 'gstper', 'tax', 'taxpct', 'taxrate', 'igst', 'igstpct'] },
  { key: 'mrp', header: 'MRP (₹)', required: false, kind: 'money', width: 10, help: 'MRP per pack printed on this batch. Blank: the catalogue MRP.', example: 34, aliases: ['mrp', 'mrprate', 'maxretailprice'] },
  { key: 'rackLocation', header: 'Rack', required: false, kind: 'text', width: 9, help: 'Optional. Where it goes in the store.', example: 'A3-2', aliases: ['rack', 'racklocation', 'location', 'shelf', 'bin'] },
]

export interface BillHeader {
  supplierName: string | null
  supplierGstin: string | null
  supplierInvoiceNo: string | null
  supplierInvoiceDate: string | null
}

export interface BillLine {
  row: number
  medicineCode: string | null
  name: string | null
  pack: string | null
  values: { batchNo: string; mfgDate: string; expiryDate: string; qty: string; freeQty: string; purchaseRate: string; discountPct: string; gstRate: string; mrp: string; rackLocation: string }
  problems: string[]
}

export interface Bill {
  header: BillHeader
  lines: BillLine[]
  /** File-level notes (lines beyond the limit, ignored columns). */
  notes: string[]
  sheetName: string | null
  /** Catalogue columns the bill also has (generic name, category, prescription…), by sheet row: used if a medicine is new to KDC+. */
  extras: Map<number, CatalogueExtras>
}

export class BillError extends Error {}

const TEMPLATE_SHEET = 'Supplier bill'
const HEADER_FIELDS: { key: keyof BillHeader; label: string; test: RegExp }[] = [
  { key: 'supplierName', label: 'Supplier name', test: /^(supplier|distributor|vendor|party|seller|stockist)(name)?$/ },
  { key: 'supplierGstin', label: 'Supplier GSTIN', test: /^(supplier|distributor|vendor|party|seller)?gst(in|no|number)$/ },
  { key: 'supplierInvoiceNo', label: 'Invoice no.', test: /^(supplier)?(invoice|bill|inv)(no|number)$/ },
  { key: 'supplierInvoiceDate', label: 'Invoice date', test: /^(supplier)?(invoice|bill|inv)date$|^date$/ },
]

const keyOf = (s: string) => s.toLowerCase().replace(/₹|\(.*?\)|\*/g, '').replace(/[^a-z0-9]/g, '')
const ALIAS = new Map<string, BillColumn>(BILL_COLUMNS.flatMap((c) => [[keyOf(c.header), c.key] as const, ...c.aliases.map((a) => [a, c.key] as const)]))
const SPLIT_GST = new Set(['cgst', 'cgstpct', 'cgstrate', 'cgstper', 'sgst', 'sgstpct', 'sgstrate', 'sgstper', 'utgst', 'utgstpct'])

/* ------------------------------------------------------------------ template */

const pad = (n: number) => String(n).padStart(2, '0')
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

/** The template: invoice details on top, then the lines table (header frozen, formats and checks set), and a "How to fill it" sheet. */
export function billTemplate(): Blob {
  const headerRow = 7
  const bill: WriteSheet = {
    name: TEMPLATE_SHEET,
    headerRow,
    dataRows: MAX_BILL_LINES,
    columns: [
      ...BILL_COLUMNS.map((c) => ({ width: c.width, style: c.kind === 'date' ? 'date' : c.kind === 'money' || c.kind === 'pct' ? 'money' : c.kind === 'int' ? 'int' : 'text' }) as const),
      ...NEW_MEDICINE_COLUMNS.map((c) => ({ width: c.width, style: c.int ? 'int' : 'text' }) as const),
    ],
    rows: [
      [{ v: 'Supplier bill → KDC+ goods receipt', s: 'title' }],
      [{ v: 'Supplier name', s: 'bold' }, { v: null, s: 'text' }],
      [{ v: 'Supplier GSTIN', s: 'bold' }, { v: null, s: 'text' }],
      [{ v: 'Invoice no.', s: 'bold' }, { v: null, s: 'text' }],
      [{ v: 'Invoice date', s: 'bold' }, { v: null, s: 'date' }],
      [{ v: 'Fill one line per batch below. Columns marked * are required. See “How to fill it” for each column.', s: 'note' }],
      [...BILL_COLUMNS.map((c) => ({ v: c.required ? `${c.header} *` : c.header, s: c.required ? ('header' as const) : ('headerOptional' as const) })), ...NEW_MEDICINE_COLUMNS.map((c) => ({ v: c.header, s: 'headerOptional' as const }))],
    ],
    validations: [
      { col: BILL_COLUMNS.findIndex((c) => c.key === 'gstRate'), list: [0, 5, 12, 18], prompt: 'Blank: the KDC+ catalogue’s GST rate.' },
      { col: BILL_COLUMNS.findIndex((c) => c.key === 'qty'), wholeFrom: 1, prompt: 'Packs billed, not tablets.' },
      { col: BILL_COLUMNS.findIndex((c) => c.key === 'freeQty'), wholeFrom: 0 },
      { col: BILL_COLUMNS.findIndex((c) => c.key === 'purchaseRate'), decimalFrom: 0, prompt: 'Per pack, before GST (PTR).' },
      { col: BILL_COLUMNS.findIndex((c) => c.key === 'mrp'), decimalFrom: 0.01 },
    ],
  }
  const help: WriteSheet = {
    name: 'How to fill it',
    columns: [{ width: 18 }, { width: 11 }, { width: 70 }, { width: 18 }],
    rows: [
      [{ v: 'Supplier bill: how to fill it', s: 'title' }],
      [{ v: 'Fill the “Supplier bill” sheet (or upload the bill your distributor sends as Excel), then in the Partner portal open Receipts → New receipt → Upload bill. You check every line before it’s added; nothing goes into stock until you post the receipt.', s: 'note' }],
      [],
      [{ v: 'Column', s: 'header' }, { v: 'Required', s: 'header' }, { v: 'What to enter', s: 'header' }, { v: 'Example', s: 'header' }],
      ...BILL_COLUMNS.map((c) => [{ v: c.header, s: 'bold' as const }, c.required ? 'Yes' : 'Optional', { v: c.help, s: 'note' as const }, { v: c.example, s: 'example' as const }]),
      ...NEW_MEDICINE_COLUMNS.map((c) => [{ v: c.header, s: 'bold' as const }, 'New medicine', { v: c.help, s: 'note' as const }, { v: c.example[0], s: 'example' as const }]),
      [],
      [{ v: `• Up to ${MAX_BILL_LINES} lines per receipt. A longer bill: split it into two receipts.`, s: 'note' }],
      [{ v: '• The same batch you already have in stock needs the same expiry and MRP.', s: 'note' }],
      [{ v: '• A medicine not yet in KDC+ is added to the catalogue from this bill: give its MRP, and the Category, Generic name, Brand and Prescription columns so nothing is guessed.', s: 'note' }],
    ],
  }
  return writeXlsx([bill, help])
}

/* ------------------------------------------------------------------ reading */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
function valid(y: number, mo: number, d: number): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > lastDay(y, mo)) return null
  return `${y}-${pad(mo)}-${pad(d)}`
}

/**
 * YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, DD.MM.YY, month-only MM/YYYY or MM/YY, and "May-28" / "May 2028". Blank is ''.
 * A month-only date is the end of that month (an expiry), or its first day with `monthStart` (a mfg date).
 */
export function normaliseDate(v: string, monthStart = false): string | null {
  const s = v.trim()
  if (!s) return ''
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
  if (m) return valid(+m[1], +m[2], +m[3])
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(s)
  if (m) return valid(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1])
  m = /^(\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s)
  if (m) {
    const y = m[2].length === 2 ? 2000 + +m[2] : +m[2]
    return valid(y, +m[1], monthStart ? 1 : lastDay(y, +m[1]))
  }
  m = /^([a-z]{3})[a-z]*[\s\-/.']*(\d{2}|\d{4})$/i.exec(s)
  if (m) {
    const mo = MONTHS.indexOf(m[1].toLowerCase()) + 1
    const y = m[2].length === 2 ? 2000 + +m[2] : +m[2]
    return mo ? valid(y, mo, monthStart ? 1 : lastDay(y, mo)) : null
  }
  return null
}

const cellText = (c: Cell) => (c === null || c === undefined ? '' : String(c).trim())

/** Reads a bill from an .xlsx or .csv file. */
export async function readBill(file: File): Promise<Bill> {
  const buf = await file.arrayBuffer()
  let sheets: { name: string | null; rows: Cell[][] }[]
  if (/\.csv$/i.test(file.name) || file.type === 'text/csv') sheets = [{ name: null, rows: parseCsv(new TextDecoder().decode(buf)) }]
  else {
    try {
      sheets = readXlsx(buf)
    } catch (e) {
      throw new BillError(e instanceof XlsxError ? e.message : 'The file couldn’t be read.')
    }
  }
  const found = sheets.map((s) => ({ s, h: findHeader(s.rows) })).filter((x) => x.h)
  const pick = found.find((x) => x.s.name === TEMPLATE_SHEET) ?? found.sort((a, b) => b.h!.map.size - a.h!.map.size)[0]
  if (!pick?.h) throw new BillError('No table of medicines found. The row above the lines should name the columns, e.g. “Medicine name”, “Batch no.”, “Expiry”, “Qty”, “Rate”. Download the template to see them.')
  const { index, map, cgst, ignored } = pick.h
  const missing = BILL_COLUMNS.filter((c) => c.required && !map.has(c.key) && !(c.key === 'name' && map.has('medicineCode'))).map((c) => c.header)
  if (missing.length) throw new BillError(`Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. Rename the bill’s columns to match, or use the template.`)

  const header = readHeader(pick.s.rows.slice(0, index))
  const extraCols = extraColumns(pick.s.rows[index], new Set([...map.values(), ...cgst]))
  const extras = new Map<number, CatalogueExtras>()
  const notes: string[] = []
  const lines: BillLine[] = []
  const data = pick.s.rows.slice(index + 1)
  for (let i = 0; i < data.length; i++) {
    const cells = data[i]
    if (!cells || !cells.some((c) => cellText(c) !== '')) continue
    const at = (k: BillColumn) => (map.has(k) ? (cells[map.get(k)!] ?? null) : null)
    const text = (k: BillColumn) => cellText(at(k))
    // Bills end with totals ("Total", "Grand total", "Net amount"): stop at a row with no batch and a total-ish label.
    const label = cells.map(cellText).find(Boolean)?.toLowerCase() ?? ''
    if (!text('batchNo') && /total|amount|net|round|taxable|cgst|sgst|e\.?\s*&\s*o/.test(label)) break
    if (lines.length >= MAX_BILL_LINES) {
      notes.push(`Only the first ${MAX_BILL_LINES} lines were read (a receipt takes up to ${MAX_BILL_LINES}). Put the rest on a second receipt.`)
      break
    }
    const problems: string[] = []
    const num = (k: BillColumn, label2: string) => {
      const v = at(k)
      if (v === null || cellText(v) === '') return ''
      const n = cellNumber(typeof v === 'number' ? v : String(v))
      if (!Number.isFinite(n)) {
        problems.push(`${label2} “${cellText(v)}” isn’t a number`)
        return ''
      }
      return String(Math.round(n * 100) / 100)
    }
    const day = (k: BillColumn, label2: string) => {
      const raw = text(k)
      if (!raw) return ''
      const d = normaliseDate(raw, k === 'mfgDate')
      if (d === null) problems.push(`${label2} “${raw}” isn’t a date`)
      return d ?? ''
    }
    let gst = num('gstRate', 'GST')
    if (gst) gst = String(gstPercent(Number(gst)))
    if (!gst && cgst.length) {
      const parts = cgst.map((ci) => gstPercent(cellNumber(cellText(cells[ci])))).filter((n) => Number.isFinite(n) && n > 0)
      if (parts.length) gst = String(parts.reduce((t, n) => t + n, 0))
    }
    const name = text('name') || null
    // Only a KDC+ catalogue code; a pharmacy's own item code ("KDC-SMP-001", "SKU123") is ignored and the name is used.
    const code = /^KDC-MD-[A-Z0-9]+$/.test(text('medicineCode').toUpperCase()) ? text('medicineCode').toUpperCase() : null
    if (!name && !code) problems.push('No medicine name')
    const values = {
      batchNo: text('batchNo').toUpperCase(),
      mfgDate: day('mfgDate', 'Mfg date'),
      expiryDate: day('expiryDate', 'Expiry'),
      qty: num('qty', 'Qty'),
      freeQty: num('freeQty', 'Free'),
      purchaseRate: num('purchaseRate', 'Rate'),
      discountPct: num('discountPct', 'Disc %'),
      gstRate: gst,
      mrp: num('mrp', 'MRP'),
      rackLocation: text('rackLocation'),
    }
    if (!values.batchNo) problems.push('No batch number')
    if (!values.expiryDate && !problems.some((p) => p.startsWith('Expiry'))) problems.push('No expiry date')
    if (!values.qty && !problems.some((p) => p.startsWith('Qty'))) problems.push('No quantity')
    lines.push({ row: index + i + 2, medicineCode: code, name, pack: text('pack') || null, values, problems })
    if (extraCols.size) extras.set(index + i + 2, extrasOf(cells, extraCols))
  }
  if (!lines.length) throw new BillError('The table has column names but no lines under them.')
  const unused = ignored.filter((h) => ![...extraCols.values()].some((i) => cellText(pick.s.rows[index][i]) === h))
  if (unused.length) notes.push(`Not used: ${unused.slice(0, 8).join(', ')}${unused.length > 8 ? '…' : ''}.`)
  return { header, lines, notes, sheetName: pick.s.name, extras }
}

function findHeader(rows: Cell[][]) {
  let best: { index: number; map: Map<BillColumn, number>; cgst: number[]; ignored: string[] } | null = null
  rows.slice(0, 40).forEach((cells, index) => {
    if (!cells) return
    const map = new Map<BillColumn, number>()
    const cgst: number[] = []
    const ignored: string[] = []
    cells.forEach((c, i) => {
      const t = cellText(c)
      if (!t) return
      const k = keyOf(t)
      const col = ALIAS.get(k)
      if (col && !map.has(col)) map.set(col, i)
      else if (SPLIT_GST.has(k)) cgst.push(i)
      else ignored.push(t)
    })
    if (map.size >= 4 && (!best || map.size > best.map.size)) best = { index, map, cgst, ignored }
  })
  return best as { index: number; map: Map<BillColumn, number>; cgst: number[]; ignored: string[] } | null
}

/** "Label | value" pairs (or "Label: value" in one cell) above the table. */
function readHeader(rows: Cell[][]): BillHeader {
  const out: BillHeader = { supplierName: null, supplierGstin: null, supplierInvoiceNo: null, supplierInvoiceDate: null }
  for (const cells of rows) {
    if (!cells) continue
    cells.forEach((c, i) => {
      const raw = cellText(c)
      if (!raw) return
      const [label, inline] = raw.includes(':') ? [raw.slice(0, raw.indexOf(':')), raw.slice(raw.indexOf(':') + 1).trim()] : [raw, '']
      const f = HEADER_FIELDS.find((h) => h.test.test(keyOf(label)))
      if (!f || out[f.key]) return
      const next = inline || cells.slice(i + 1).map(cellText).find(Boolean) || ''
      if (!next) return
      if (f.key === 'supplierInvoiceDate') out.supplierInvoiceDate = normaliseDate(next) || null
      else if (f.key === 'supplierGstin') out.supplierGstin = GSTIN.test(next.toUpperCase().replace(/\s/g, '')) ? next.toUpperCase().replace(/\s/g, '') : null
      else out[f.key] = next.slice(0, f.key === 'supplierName' ? 160 : 40)
    })
  }
  // Bills print the distributor's name as a bare title on top ("SRI BALAJI PHARMA DISTRIBUTORS").
  if (!out.supplierName) {
    const title = rows
      .slice(0, 3)
      .flatMap((cells) => (cells ?? []).map(cellText))
      .find((t) => /^[a-z][a-z0-9 .&,'()/-]{3,}$/i.test(t) && /[a-z]{3}/i.test(t) && !/invoice|bill|tax|gst|estimate|challan|original|duplicate|copy|page|date|phone|mobile|address|dl ?no/i.test(t) && !HEADER_FIELDS.some((h) => h.test.test(keyOf(t))))
    if (title) out.supplierName = title.slice(0, 160)
  }
  return out
}

/** A note of how the bill's fields map, for the review. */
export const HEADER_LABEL: Record<keyof BillHeader, string> = Object.fromEntries(HEADER_FIELDS.map((f) => [f.key, f.label])) as Record<keyof BillHeader, string>
