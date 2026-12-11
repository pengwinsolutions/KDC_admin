// The opening-stock spreadsheet: its columns (with the header names other pharmacy
// software exports use), the downloadable template, and reading an uploaded .xlsx or
// .csv into rows for the server's check.
import { isTextTable, parseCsv } from '@/lib/csv'
import { cellNumber, gstPercent, readXlsx, writeXlsx, XlsxError, type Cell, type WriteSheet } from '@/lib/xlsx'
import type { StockImportRow } from '@/services/portal/stock-imports'
import { extraColumns, extrasOf, NEW_MEDICINE_COLUMNS, type CatalogueExtras } from '../../pharmacy/catalogue-import/sheet'
import { normaliseDate } from '../receipt-sheet'

export type ColumnKey = 'medicineCode' | 'name' | 'pack' | 'batchNo' | 'mfgDate' | 'expiryDate' | 'qty' | 'purchaseRate' | 'gstRate' | 'mrp' | 'rackLocation'
type Kind = 'text' | 'date' | 'int' | 'money' | 'gst'

interface Column {
  key: ColumnKey
  header: string
  required: boolean
  kind: Kind
  width: number
  help: string
  example: [string | number, string | number]
  /** Header names (lowercase, letters and digits only) that mean this column. */
  aliases: string[]
}

export const COLUMNS: Column[] = [
  { key: 'medicineCode', header: 'KDC+ code', required: false, kind: 'text', width: 16, help: 'Optional. The KDC+ medicine code (KDC-MD-…). When given, it is used instead of the name.', example: ['', 'KDC-MD-7Q2M9X'], aliases: ['kdccode', 'kdcpluscode', 'medicinecode', 'kdcmedicinecode', 'code'] },
  { key: 'name', header: 'Medicine name', required: true, kind: 'text', width: 34, help: 'As on the pack or in your old software. Matched to the KDC+ catalogue; you can fix any that don’t match before importing.', example: ['Dolo 650 Tablet', 'Telma 40 Tablet'], aliases: ['medicinename', 'medicine', 'itemname', 'item', 'product', 'productname', 'name', 'description', 'itemdescription', 'drugname', 'brandname'] },
  { key: 'pack', header: 'Pack', required: false, kind: 'text', width: 20, help: 'Optional. Packing or strength, e.g. "Strip of 15 tablets" or "10x10". Helps pick the right medicine when names are alike.', example: ['Strip of 15 tablets', ''], aliases: ['pack', 'packing', 'packsize', 'unit', 'uom', 'strength', 'form'] },
  { key: 'batchNo', header: 'Batch no.', required: true, kind: 'text', width: 14, help: 'Exactly as printed on the pack.', example: ['DL4521', 'TL0098'], aliases: ['batchno', 'batch', 'batchnumber', 'lotno', 'lot', 'bno'] },
  { key: 'mfgDate', header: 'Mfg date', required: false, kind: 'date', width: 13, help: 'Optional. DD-MM-YYYY, or MM/YYYY (means the 1st of that month).', example: ['01-06-2026', ''], aliases: ['mfgdate', 'mfg', 'manufactured', 'manufacturingdate', 'mfd', 'mfddate'] },
  { key: 'expiryDate', header: 'Expiry date', required: true, kind: 'date', width: 13, help: 'DD-MM-YYYY, or MM/YYYY as on the pack (means the end of that month). Expired stock isn’t imported.', example: ['31-05-2028', '11/2027'], aliases: ['expirydate', 'expiry', 'exp', 'expdate', 'expdt', 'expirydt', 'useby', 'bestbefore'] },
  { key: 'qty', header: 'Qty (packs)', required: true, kind: 'int', width: 12, help: 'Whole packs on the shelf now (strips, bottles, tubes…), not tablets.', example: [24, 10], aliases: ['qtypacks', 'qty', 'quantity', 'stock', 'closingstock', 'clstock', 'clqty', 'balance', 'balanceqty', 'onhand', 'packs', 'currentstock'] },
  { key: 'purchaseRate', header: 'Purchase rate (₹)', required: true, kind: 'money', width: 16, help: 'What you paid per pack, excluding GST. Used for your stock value and margins; never shown to patients.', example: [22.5, 92], aliases: ['purchaserate', 'purchaseprice', 'prate', 'purrate', 'rate', 'cost', 'costprice', 'ptr', 'netrate', 'landingcost'] },
  { key: 'gstRate', header: 'GST %', required: false, kind: 'gst', width: 9, help: 'Optional: 0, 5, 12 or 18. Left blank, the medicine’s GST rate in the KDC+ catalogue is used.', example: [12, ''], aliases: ['gst', 'gstrate', 'gstpct', 'gstpercent', 'tax', 'taxrate', 'taxpct', 'igst'] },
  { key: 'mrp', header: 'MRP (₹)', required: false, kind: 'money', width: 11, help: 'Optional. MRP per pack as printed on this batch. Left blank, the KDC+ catalogue MRP is used.', example: [34, 138], aliases: ['mrp', 'mrprate', 'maxretailprice', 'retailprice'] },
  { key: 'rackLocation', header: 'Rack', required: false, kind: 'text', width: 10, help: 'Optional. Where it sits in the store, e.g. A3-2.', example: ['A3-2', ''], aliases: ['rack', 'racklocation', 'location', 'shelf', 'bin'] },
]

const TEMPLATE_SHEET = 'Opening stock'
const key = (s: string) => s.toLowerCase().replace(/₹|\(.*?\)/g, '').replace(/[^a-z0-9]/g, '')
const ALIAS = new Map<string, ColumnKey>(COLUMNS.flatMap((c) => [[key(c.header), c.key] as const, ...c.aliases.map((a) => [a, c.key] as const)]))

/** The template: the sheet to fill (formatted, validated, header frozen) and a "How to fill it" sheet with examples. */
export function templateBlob(today: string): Blob {
  const fill: WriteSheet = {
    name: TEMPLATE_SHEET,
    headerRow: 1,
    dataRows: 3000,
    columns: [
      ...COLUMNS.map((c) => ({ width: c.width, style: c.kind === 'date' ? 'date' : c.kind === 'money' ? 'money' : c.kind === 'int' || c.kind === 'gst' ? 'int' : 'text' }) as const),
      ...NEW_MEDICINE_COLUMNS.map((c) => ({ width: c.width, style: c.int ? 'int' : 'text' }) as const),
    ],
    rows: [[...COLUMNS.map((c) => ({ v: c.required ? `${c.header} *` : c.header, s: c.required ? 'header' : 'headerOptional' }) as const), ...NEW_MEDICINE_COLUMNS.map((c) => ({ v: c.header, s: 'headerOptional' }) as const)]],
    validations: [
      { col: COLUMNS.findIndex((c) => c.key === 'gstRate'), list: [0, 5, 12, 18], prompt: 'Leave blank to use the KDC+ catalogue’s GST rate.' },
      { col: COLUMNS.findIndex((c) => c.key === 'qty'), wholeFrom: 1, prompt: 'Whole packs on the shelf (strips, bottles), not tablets.' },
      { col: COLUMNS.findIndex((c) => c.key === 'purchaseRate'), decimalFrom: 0, prompt: 'Per pack, excluding GST.' },
      { col: COLUMNS.findIndex((c) => c.key === 'mrp'), decimalFrom: 0.01, prompt: 'Per pack, as printed on this batch.' },
      { col: COLUMNS.findIndex((c) => c.key === 'expiryDate'), dateAfter: today, prompt: 'DD-MM-YYYY. Month-only (MM/YYYY) is fine too: type it as text.' },
    ],
  }
  const help: WriteSheet = {
    name: 'How to fill it',
    columns: [{ width: 22 }, { width: 12 }, { width: 70 }, { width: 22 }, { width: 22 }],
    rows: [
      [{ v: 'KDC+ opening stock: how to fill it', s: 'title' }],
      [{ v: 'Fill the “Opening stock” sheet with one row per batch on your shelves, then upload the file in the Partner portal (Inventory → Import stock). You will see every row checked before anything is added. Columns marked * are required. You can also paste a stock report from your old software: common column names (Item Name, Batch, Exp, Qty, P.Rate, MRP, GST%) are recognised.', s: 'note' }],
      [],
      [{ v: 'Column', s: 'header' }, { v: 'Required', s: 'header' }, { v: 'What to enter', s: 'header' }, { v: 'Example 1', s: 'header' }, { v: 'Example 2', s: 'header' }],
      ...COLUMNS.map((c) => [{ v: c.header, s: 'bold' as const }, c.required ? 'Yes' : 'Optional', { v: c.help, s: 'note' as const }, { v: c.example[0], s: 'example' as const }, { v: c.example[1], s: 'example' as const }]),
      ...NEW_MEDICINE_COLUMNS.map((c) => [{ v: c.header, s: 'bold' as const }, 'New medicine', { v: c.help, s: 'note' as const }, { v: c.example[0], s: 'example' as const }, { v: c.example[1], s: 'example' as const }]),
      [],
      [{ v: 'Good to know', s: 'bold' }],
      [{ v: '• One row per batch. The same medicine and batch twice: combine them into one row.', s: 'note' }],
      [{ v: '• A batch you already have in KDC+ adds to it (same expiry and MRP needed).', s: 'note' }],
      [{ v: '• A medicine not yet in KDC+ is added to the catalogue from this file: give its MRP, and the Category, Generic name, Brand and Prescription columns so nothing is guessed.', s: 'note' }],
      [{ v: '• Expired stock isn’t imported. Write it off in your old system instead.', s: 'note' }],
      [{ v: '• Opening stock isn’t a purchase: it doesn’t appear in your purchase or GST registers.', s: 'note' }],
      [{ v: '• Up to 10,000 rows per file. The same file can’t be imported twice by mistake.', s: 'note' }],
    ],
  }
  return writeXlsx([fill, help])
}

export interface ReadResult {
  rows: StockImportRow[]
  /** Problems found while reading (before the server's check), by sheet row. */
  local: Map<number, Record<string, string>>
  sheetName: string | null
  mapped: { column: ColumnKey; header: string }[]
  ignored: string[]
  missing: ColumnKey[]
  /** Catalogue columns the file also has (generic name, category, prescription…), by sheet row: used if a medicine is new to KDC+. */
  extras: Map<number, CatalogueExtras>
}

export class SheetError extends Error {}

/** Max data rows per file. */
export const MAX_ROWS = 10_000

/** Reads an uploaded .xlsx or .csv: finds the header row, maps its columns, and turns each data row into a row to check. */
export async function readStockFile(file: File): Promise<ReadResult> {
  const buf = await file.arrayBuffer()
  let sheets: { name: string | null; rows: Cell[][] }[]
  if (isTextTable(file, buf)) sheets = [{ name: null, rows: parseCsv(new TextDecoder().decode(buf)) }]
  else {
    try {
      sheets = readXlsx(buf)
    } catch (e) {
      throw new SheetError(e instanceof XlsxError ? e.message : 'The file couldn’t be read.')
    }
  }
  // The template's sheet if present; else the sheet whose header row matches best.
  const scored = sheets.map((s) => ({ s, h: findHeader(s.rows) })).filter((x) => x.h)
  const pick = scored.find((x) => x.s.name === TEMPLATE_SHEET) ?? scored.sort((a, b) => b.h!.score - a.h!.score)[0]
  if (!pick?.h) throw new SheetError('No header row found. The first row should name the columns, e.g. “Medicine name”, “Batch no.”, “Expiry date”, “Qty (packs)”, “Purchase rate (₹)”. Download the template to see them.')
  const { index, map, ignored } = pick.h
  const missing = COLUMNS.filter((c) => c.required && !map.has(c.key) && !(c.key === 'name' && map.has('medicineCode'))).map((c) => c.key)
  if (missing.length) throw new SheetError(`These columns are missing: ${missing.map((k) => COLUMNS.find((c) => c.key === k)!.header).join(', ').replace(/\.$/, '')}. Add them (or rename your columns to match the template) and upload again.`)

  const rows: StockImportRow[] = []
  const local = new Map<number, Record<string, string>>()
  const extraCols = extraColumns(pick.s.rows[index], new Set(map.values()))
  const extras = new Map<number, CatalogueExtras>()
  const data = pick.s.rows.slice(index + 1)
  data.forEach((cells, i) => {
    if (!cells || !cells.some((c) => c !== null && c !== '')) return
    // Stock reports end with totals ("TOTAL", "Grand total"): a row with no batch and a total label isn't a medicine.
    const label = String(cells.find((c) => c !== null && c !== '') ?? '').trim().toLowerCase()
    if ((!map.has('batchNo') || !String(cells[map.get('batchNo')!] ?? '').trim()) && /^(grand\s*|sub\s*)?total\b|^net\s+(amount|value)\b/.test(label)) return
    const sheetRow = index + i + 2
    const errs: Record<string, string> = {}
    const get = (k: ColumnKey) => (map.has(k) ? (cells[map.get(k)!] ?? null) : null)
    const text = (k: ColumnKey) => {
      const v = get(k)
      return v === null || v === '' ? null : String(v).trim()
    }
    const num = (k: ColumnKey, label: string) => {
      const v = get(k)
      if (v === null || v === '') return null
      const n = cellNumber(typeof v === 'number' ? v : String(v))
      if (!Number.isFinite(n)) {
        errs[k] = `${label} “${String(v)}” isn’t a number`
        return null
      }
      return Math.round(n * 100) / 100
    }
    const date = (k: ColumnKey, label: string) => {
      const v = get(k)
      if (v === null || v === '') return null
      const d = typeof v === 'string' ? parseDate(v, k === 'mfgDate') : null
      if (!d) errs[k] = `${label} “${String(v)}” isn’t a date (use DD-MM-YYYY or MM/YYYY)`
      return d
    }
    rows.push({
      row: sheetRow,
      // Only a KDC+ catalogue code; a pharmacy's own item code is ignored and the name is used.
      medicineCode: ((c) => (c && /^KDC-MD-[A-Z0-9]+$/.test(c) ? c : null))(text('medicineCode')?.toUpperCase() ?? null),
      name: text('name'),
      pack: text('pack'),
      batchNo: text('batchNo')?.toUpperCase() ?? null,
      mfgDate: date('mfgDate', 'Mfg date'),
      expiryDate: date('expiryDate', 'Expiry'),
      qty: num('qty', 'Qty'),
      purchaseRate: num('purchaseRate', 'Purchase rate'),
      gstRate: ((g) => (g === null ? null : gstPercent(g)))(num('gstRate', 'GST')),
      mrp: num('mrp', 'MRP'),
      rackLocation: text('rackLocation'),
    })
    if (Object.keys(errs).length) local.set(sheetRow, errs)
    if (extraCols.size) extras.set(sheetRow, extrasOf(cells, extraCols))
  })
  if (!rows.length) throw new SheetError('The sheet has a header but no rows under it.')
  if (rows.length > MAX_ROWS) throw new SheetError(`This file has ${rows.length.toLocaleString('en-IN')} rows; up to ${MAX_ROWS.toLocaleString('en-IN')} per file. Split it into smaller files.`)
  const headerCells = pick.s.rows[index]
  return {
    rows,
    local,
    sheetName: pick.s.name,
    mapped: [...map.entries()].map(([column, i]) => ({ column, header: String(headerCells[i] ?? '') })),
    ignored: ignored.filter((h) => ![...extraCols.values()].some((i) => String(headerCells[i] ?? '') === h)),
    missing: [],
    extras,
  }
}

function findHeader(rows: Cell[][]): { index: number; map: Map<ColumnKey, number>; ignored: string[]; score: number } | null {
  let best: { index: number; map: Map<ColumnKey, number>; ignored: string[]; score: number } | null = null
  rows.slice(0, 15).forEach((cells, index) => {
    if (!cells) return
    const map = new Map<ColumnKey, number>()
    const ignored: string[] = []
    cells.forEach((c, i) => {
      if (c === null || c === '') return
      const k = ALIAS.get(key(String(c).replace(/\*/g, '')))
      if (k && !map.has(k)) map.set(k, i)
      else ignored.push(String(c))
    })
    if (map.size >= 3 && (!best || map.size > best.score)) best = { index, map, ignored, score: map.size }
  })
  return best
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** DD-MM-YYYY, YYYY-MM-DD, MM/YYYY, MM/YY and "May-28" / "May 2028"; month-only is the end of the month, or the 1st with `monthStart` (mfg). */
export function parseDate(v: string, monthStart = false): string | null {
  const s = v.trim()
  const d = normaliseDate(s, monthStart)
  if (d) return d
  const m = /^([a-z]{3})[a-z]*[\s\-/.']*(\d{2}|\d{4})$/i.exec(s)
  if (m) {
    const mo = MONTHS.indexOf(m[1].toLowerCase()) + 1
    if (!mo) return null
    const y = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2])
    return normaliseDate(`${mo}/${y}`, monthStart)
  }
  return null
}

/** SHA-256 of the file (hex), so the same file isn't imported twice by mistake. */
export async function fileHash(file: File): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}
