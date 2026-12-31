// The medicine catalogue spreadsheet: its columns (with names other pharmacy software
// exports use), the downloadable template, and reading an uploaded .xlsx or .csv into
// rows for the server's check (POST /admin/medicines/import/check).
import { isTextTable, parseCsv } from '@/lib/csv'
import { readXlsx, writeXlsx, XlsxError, type Cell, type WriteSheet } from '@/lib/xlsx'
import type { CatalogueRow } from '@/services/catalogue-import.service'

type Key = Exclude<keyof CatalogueRow, 'row'>
interface Column {
  key: Key
  header: string
  required: boolean
  width: number
  style?: 'money' | 'int' | 'text'
  help: string
  example: [string | number, string | number]
  /** Header names (lowercase letters and digits) that mean this column. */
  aliases: string[]
}

export const COLUMNS: Column[] = [
  { key: 'code', header: 'KDC+ code', required: false, width: 16, help: 'Leave blank for a new medicine. To change one already in the catalogue, give its code (KDC-MD-…).', example: ['', 'KDC-MD-7Q2M9X'], aliases: ['kdccode', 'kdcpluscode', 'medicinecode', 'code'] },
  { key: 'name', header: 'Medicine name', required: true, width: 32, help: 'Brand name with strength and form, as on the pack.', example: ['Dolo 650 Tablet', 'Azithral 500 Tablet'], aliases: ['medicinename', 'name', 'itemname', 'item', 'product', 'productname', 'brandname', 'drugname'] },
  { key: 'generic', header: 'Generic name', required: false, width: 28, help: 'Recommended. Salt and strength, e.g. "Paracetamol 650 mg". Blank: the salts, or the medicine name (no substitutes until it’s completed).', example: ['Paracetamol 650 mg', 'Azithromycin 500 mg'], aliases: ['generic', 'genericname', 'composition', 'molecule'] },
  { key: 'salts', header: 'Salts', required: false, width: 24, help: 'Recommended. Active ingredients, separated by commas. Used for search, substitutes and the patient allergy check. Blank: taken from the generic name.', example: ['Paracetamol', 'Azithromycin'], aliases: ['salts', 'salt', 'ingredients', 'activeingredients', 'saltcomposition'] },
  { key: 'brand', header: 'Brand / company', required: false, width: 20, help: 'Recommended. The marketing company. Blank: the manufacturer, or the first word of the name.', example: ['Micro Labs', 'Alembic'], aliases: ['brand', 'company', 'marketer', 'marketedby'] },
  { key: 'manufacturer', header: 'Manufacturer', required: false, width: 24, help: 'Optional. Manufacturer, if different from the brand.', example: ['Micro Labs Ltd', ''], aliases: ['manufacturer', 'mfr', 'mfgby', 'manufacturedby'] },
  { key: 'pack', header: 'Pack', required: false, width: 20, help: 'Recommended. What one unit sold is, e.g. "Strip of 15 tablets", "Bottle of 100 ml". Blank: "Pack of 1".', example: ['Strip of 15 tablets', 'Strip of 3 tablets'], aliases: ['pack', 'packing', 'packsize', 'packaging'] },
  { key: 'strength', header: 'Strength', required: false, width: 12, help: 'Optional, e.g. "650 mg". Shown to doctors when they prescribe.', example: ['650 mg', '500 mg'], aliases: ['strength', 'dose', 'dosage'] },
  { key: 'dosageForm', header: 'Form', required: false, width: 12, help: 'Optional: tablet, capsule, syrup, suspension, injection, ointment, cream, gel, drops, inhaler, powder, sachet, solution, spray or other.', example: ['Tablet', 'Tablet'], aliases: ['form', 'dosageform', 'type'] },
  { key: 'unitsPerPack', header: 'Units per pack', required: false, width: 10, style: 'int', help: 'Optional. Tablets in a strip, ml in a bottle…', example: [15, 3], aliases: ['unitsperpack', 'units', 'packqty', 'qtyperpack', 'conversion'] },
  { key: 'category', header: 'Category', required: false, width: 20, help: 'Recommended. A category name (e.g. "Pain relief"). A new name creates the category. Blank: "General".', example: ['Pain relief', 'Antibiotics'], aliases: ['category', 'therapy', 'therapeuticclass', 'group'] },
  { key: 'mrp', header: 'MRP (₹)', required: true, width: 10, style: 'money', help: 'Per pack, as printed.', example: [34, 119.5], aliases: ['mrp', 'maxretailprice'] },
  { key: 'price', header: 'Selling price (₹)', required: false, width: 12, style: 'money', help: 'Optional. What patients pay per pack; blank means the MRP. Can’t be above the MRP.', example: [31, ''], aliases: ['price', 'sellingprice', 'saleprice', 'rate', 'salerate'] },
  { key: 'gstRate', header: 'GST %', required: false, width: 8, style: 'int', help: 'Recommended: 0, 5, 12 or 18. Blank: 5% for a new medicine.', example: [12, 12], aliases: ['gst', 'gstrate', 'gstpct', 'tax', 'taxrate'] },
  { key: 'hsnCode', header: 'HSN code', required: false, width: 12, help: 'Optional. 4–8 digits (medicines are usually 3004…).', example: ['30049099', '30042019'], aliases: ['hsn', 'hsncode', 'hsnsac'] },
  { key: 'schedule', header: 'Schedule', required: false, width: 10, help: 'Optional: OTC, H, H1, X or G. H, H1 and X always need a prescription.', example: ['OTC', 'H'], aliases: ['schedule', 'drugschedule', 'scheduletype'] },
  { key: 'rxRequired', header: 'Prescription required', required: false, width: 12, help: 'Recommended: Yes or No. Blank: Yes (prescription required) for a new medicine unless the schedule is OTC.', example: ['No', 'Yes'], aliases: ['prescriptionrequired', 'rxrequired', 'rx', 'prescription'] },
  { key: 'about', header: 'About', required: false, width: 40, help: 'Optional. A short description for the patient’s product page.', example: ['Relieves fever and mild to moderate pain.', ''], aliases: ['about', 'description', 'uses'] },
  { key: 'status', header: 'Status', required: false, width: 12, help: 'Optional: active (default) or discontinued.', example: ['active', ''], aliases: ['status'] },
]

/** Not a value the server reads: pictures are taken from the rows they sit on and sent one by one after the import. */
const PICTURE = { header: 'Picture', width: 16, help: 'Optional. A photo of the pack: Insert → Pictures, on the medicine’s own row (Place in Cell, or floating over the row). Make the row taller to see it. One per medicine.' }
const PICTURE_HEADERS = new Set(['picture', 'pictures', 'image', 'images', 'photo', 'photos', 'pic', 'medicineimage', 'productimage'])

const TEMPLATE_SHEET = 'Medicines'
const norm = (s: string) => s.toLowerCase().replace(/₹|\(.*?\)|\*/g, '').replace(/[^a-z0-9]/g, '')
const ALIAS = new Map<string, Key>(COLUMNS.flatMap((c) => [[norm(c.header), c.key] as const, ...c.aliases.map((a) => [a, c.key] as const)]))

export const MAX_ROWS = 2000
const FILE_REQUIRED = new Set<Key>(['name', 'mrp'])
/** Not required, but filled in on the safe side when missing: worth having in the file. */
const RECOMMENDED = new Set<Key>(['generic', 'salts', 'brand', 'pack', 'category', 'gstRate', 'rxRequired'])

/** A row to pre-fill the template with (e.g. medicines a supplier bill named that aren't in the catalogue). */
export type TemplateRow = Partial<Record<Key, string | number | null>>

/** The template; `rows` pre-fills it, leaving the columns only KDC+ can fill (generic, salts, brand, category…) blank. */
export function templateBlob(rows: TemplateRow[] = []): Blob {
  const fill: WriteSheet = {
    name: TEMPLATE_SHEET,
    headerRow: 1,
    dataRows: MAX_ROWS,
    columns: [...COLUMNS.map((c) => ({ width: c.width, style: c.style ?? ('text' as const) })), { width: PICTURE.width }],
    rows: [[...COLUMNS.map((c) => ({ v: c.required ? `${c.header} *` : c.header, s: c.required ? ('header' as const) : ('headerOptional' as const) })), { v: PICTURE.header, s: 'headerOptional' }], ...rows.map((r) => COLUMNS.map((c) => r[c.key] ?? null))],
    validations: [
      { col: COLUMNS.findIndex((c) => c.key === 'gstRate'), list: [0, 5, 12, 18], prompt: '0, 5, 12 or 18' },
      { col: COLUMNS.findIndex((c) => c.key === 'mrp'), decimalFrom: 0.01, prompt: 'Per pack, as printed.' },
      { col: COLUMNS.findIndex((c) => c.key === 'price'), decimalFrom: 0.01, prompt: 'Blank: the MRP. Not above the MRP.' },
      { col: COLUMNS.findIndex((c) => c.key === 'unitsPerPack'), wholeFrom: 1, prompt: 'Tablets in a strip, ml in a bottle…' },
    ],
  }
  const help: WriteSheet = {
    name: 'How to fill it',
    columns: [{ width: 22 }, { width: 10 }, { width: 70 }, { width: 24 }, { width: 24 }],
    rows: [
      [{ v: 'KDC+ medicine catalogue: how to fill it', s: 'title' }],
      [{ v: 'One row per medicine (brand + pack). Upload it in the admin panel (Pharmacy → Import medicines): every row is checked and shown to you before anything is added. Columns marked * are required. Medicines added here appear at once in the doctors’ prescribing search and in the patient app (as out of stock until a pharmacy has stock).', s: 'note' }],
      [],
      [{ v: 'Column', s: 'header' }, { v: 'Required', s: 'header' }, { v: 'What to enter', s: 'header' }, { v: 'Example 1', s: 'header' }, { v: 'Example 2', s: 'header' }],
      ...COLUMNS.map((c) => [{ v: c.header, s: 'bold' as const }, c.required ? 'Yes' : 'Optional', { v: c.help, s: 'note' as const }, { v: c.example[0], s: 'example' as const }, { v: c.example[1], s: 'example' as const }]),
      [{ v: PICTURE.header, s: 'bold' }, 'Optional', { v: PICTURE.help, s: 'note' }],
      [],
      [{ v: '• A medicine already in the catalogue (same name and pack, or its code) is left as it is unless you choose “Update existing medicines”.', s: 'note' }],
      [{ v: '• Up to 2,000 rows per file. Rows with a problem are listed: fix them on screen, or import the other rows and fix those later.', s: 'note' }],
      [{ v: '• A blank brand takes the manufacturer, a blank category files the medicine under “General”, and salts come from the generic name (each shown for you to check). The composition (generic name or salts) is never guessed.', s: 'note' }],
    ],
  }
  return writeXlsx([fill, help])
}

export class SheetError extends Error {}

export interface ReadResult {
  rows: CatalogueRow[]
  /** Pictures found in the sheet, by the row number they are on (rows with a medicine only). */
  pictures: Map<number, Blob>
  sheetName: string | null
  mapped: string[]
  ignored: string[]
  /** Required columns the file doesn't have (filled in on screen). */
  toFill: string[]
}

export async function readCatalogueFile(file: File): Promise<ReadResult> {
  const buf = await file.arrayBuffer()
  let sheets: { name: string | null; rows: Cell[][]; pictures?: Map<number, Uint8Array> }[]
  if (isTextTable(file, buf)) sheets = [{ name: null, rows: parseCsv(new TextDecoder().decode(buf)) }]
  else {
    try {
      sheets = readXlsx(buf, { pictures: true })
    } catch (e) {
      throw new SheetError(e instanceof XlsxError ? e.message : 'The file couldn’t be read.')
    }
  }
  const scored = sheets.map((s) => ({ s, h: findHeader(s.rows) })).filter((x) => x.h)
  const pick = scored.find((x) => x.s.name === TEMPLATE_SHEET) ?? scored.sort((a, b) => b.h!.map.size - a.h!.map.size)[0]
  if (!pick?.h) throw new SheetError('No header row found. The first row should name the columns: Medicine name, Generic name, Salts, Brand, Pack, Category, MRP. Download the template to see them.')
  const { index, map, ignored } = pick.h
  // Only the medicine name and MRP have to be columns in the file. Any other required column that's missing
  // (a stock list or a supplier's product list has no generic name or category) is filled in on screen.
  const missing = COLUMNS.filter((c) => FILE_REQUIRED.has(c.key) && !map.has(c.key))
  if (missing.length) throw new SheetError(`These columns are missing: ${missing.map((c) => c.header).join(', ').replace(/\.$/, '')}. Add them (or rename your columns to match the template) and upload again.`)
  const toFill = COLUMNS.filter((c) => RECOMMENDED.has(c.key) && !map.has(c.key) && !(c.key === 'salts' && map.has('generic'))).map((c) => c.header)
  const rows: CatalogueRow[] = []
  pick.s.rows.slice(index + 1).forEach((cells, i) => {
    if (!cells?.some((c) => c !== null && c !== '')) return
    const row: CatalogueRow = { row: index + i + 2 }
    for (const [k, at] of map) {
      const v = cells[at]
      if (v === null || v === undefined || v === '') continue
      ;(row as unknown as Record<string, Cell>)[k] = typeof v === 'string' ? v.trim() : v
    }
    // Salts left blank: taken from the generic name ("Paracetamol 650 mg + Caffeine 50 mg" → Paracetamol, Caffeine).
    if (!row.salts && typeof row.generic === 'string') row.salts = row.generic.split(/\s*[+,;/]\s*/).map((s) => s.replace(/\s*[\d.]+\s*(mg|mcg|g|ml|iu|%)\b.*$/i, '').trim()).filter(Boolean).join(', ')
    rows.push(row)
  })
  if (!rows.length) throw new SheetError('The sheet has a header but no rows under it.')
  if (rows.length > MAX_ROWS) throw new SheetError(`This file has ${rows.length.toLocaleString('en-IN')} rows; up to ${MAX_ROWS.toLocaleString('en-IN')} per file. Split it into smaller files.`)
  const pictures = new Map<number, Blob>()
  for (const { row } of rows) {
    const bytes = pick.s.pictures?.get(row - 1)
    if (bytes) pictures.set(row, new Blob([bytes as BlobPart]))
  }
  const head = pick.s.rows[index]
  return { rows, pictures, sheetName: pick.s.name, mapped: [...map.values()].map((i) => String(head[i] ?? '').replace(/\s*\*$/, '')), ignored, toFill }
}

function findHeader(rows: Cell[][]): { index: number; map: Map<Key, number>; ignored: string[] } | null {
  let best: { index: number; map: Map<Key, number>; ignored: string[] } | null = null
  rows.slice(0, 15).forEach((cells, index) => {
    if (!cells) return
    const map = new Map<Key, number>()
    const ignored: string[] = []
    cells.forEach((c, i) => {
      if (c === null || c === '') return
      const k = ALIAS.get(norm(String(c)))
      if (k && !map.has(k)) map.set(k, i)
      else if (!PICTURE_HEADERS.has(norm(String(c)))) ignored.push(String(c))
    })
    if (map.size >= 3 && (!best || map.size > best.map.size)) best = { index, map, ignored }
  })
  return best
}

/** What a bill or stock sheet can also say about a medicine, for adding it to the catalogue when it's new. */
export type CatalogueExtras = Partial<Pick<CatalogueRow, 'generic' | 'salts' | 'brand' | 'manufacturer' | 'category' | 'rxRequired' | 'schedule' | 'hsnCode' | 'strength' | 'dosageForm' | 'unitsPerPack' | 'about'>>
const EXTRA_KEYS = new Set<Key>(['generic', 'salts', 'brand', 'manufacturer', 'category', 'rxRequired', 'schedule', 'hsnCode', 'strength', 'dosageForm', 'unitsPerPack', 'about'])
/** The catalogue columns a bill or stock template offers, so a medicine new to KDC+ is added from the file alone. */
export const NEW_MEDICINE_COLUMNS = COLUMNS.filter((c) => EXTRA_KEYS.has(c.key)).map((c) => ({ header: c.header, width: c.width, int: c.key === 'unitsPerPack', help: `Only used when the medicine is new to KDC+. ${c.help.replace(/^(Recommended|Optional)[.:]\s*/, '')}`, example: c.example }))

/** In a bill's or stock sheet's header row: the catalogue columns among those the sheet's own reader didn't use (`used`: their indexes). */
export function extraColumns(headerCells: Cell[], used: ReadonlySet<number>): Map<keyof CatalogueExtras, number> {
  const out = new Map<keyof CatalogueExtras, number>()
  headerCells.forEach((c, i) => {
    if (used.has(i) || c === null || c === '') return
    const k = ALIAS.get(norm(String(c)))
    if (k && EXTRA_KEYS.has(k) && !out.has(k as keyof CatalogueExtras)) out.set(k as keyof CatalogueExtras, i)
  })
  return out
}

/** One data row's catalogue values, by the columns extraColumns found. */
export function extrasOf(cells: Cell[], cols: Map<keyof CatalogueExtras, number>): CatalogueExtras {
  const out: CatalogueExtras = {}
  for (const [k, i] of cols) {
    const v = cells[i]
    if (v === null || v === undefined || v === '') continue
    ;(out as Record<string, string | number | boolean>)[k] = typeof v === 'string' ? v.trim() : v
  }
  return out
}
