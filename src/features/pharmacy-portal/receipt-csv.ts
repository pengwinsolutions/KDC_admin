import { downloadCsv, parseCsv } from '@/lib/csv'

/** The columns of a receipt-lines CSV, in template order. */
export const CSV_COLUMNS = ['medicineCode', 'batchNo', 'mfgDate', 'expiryDate', 'qty', 'freeQty', 'purchaseRate', 'discountPct', 'gstRate', 'mrp', 'rackLocation'] as const
type CsvColumn = (typeof CSV_COLUMNS)[number]
const REQUIRED: CsvColumn[] = ['medicineCode', 'batchNo', 'expiryDate', 'qty', 'purchaseRate', 'gstRate', 'mrp']

/** Headers people (and supplier exports) commonly use for the same thing. */
const ALIASES: Record<string, CsvColumn> = {
  medicinecode: 'medicineCode', code: 'medicineCode', medicine: 'medicineCode', itemcode: 'medicineCode',
  batchno: 'batchNo', batch: 'batchNo', batchnumber: 'batchNo',
  mfgdate: 'mfgDate', mfg: 'mfgDate', manufactured: 'mfgDate',
  expirydate: 'expiryDate', expiry: 'expiryDate', exp: 'expiryDate', expdate: 'expiryDate',
  qty: 'qty', quantity: 'qty',
  freeqty: 'freeQty', free: 'freeQty', scheme: 'freeQty',
  purchaserate: 'purchaseRate', rate: 'purchaseRate', ptr: 'purchaseRate', cost: 'purchaseRate',
  discountpct: 'discountPct', discount: 'discountPct', disc: 'discountPct',
  gstrate: 'gstRate', gst: 'gstRate', gstpct: 'gstRate', tax: 'gstRate',
  mrp: 'mrp',
  racklocation: 'rackLocation', rack: 'rackLocation', shelf: 'rackLocation',
}

export function downloadTemplate() {
  downloadCsv('kdc-receipt-lines-template.csv', [...CSV_COLUMNS], [
    ['KDC-MD-000123', 'B2345', '2026-06-01', '2028-05-31', 10, 1, 42.5, 0, 12, 65, 'A3-2'],
    ['KDC-MD-000456', 'LT778', '', '05/2028', 5, 0, 120, 2.5, 5, 180, ''],
  ])
}

const pad = (n: number) => String(n).padStart(2, '0')
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

/**
 * A date as YYYY-MM-DD. Takes YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY and the month-only
 * MM/YYYY or MM/YY printed on packs (which means the end of that month).
 */
export function normaliseDate(v: string): string | null {
  const s = v.trim()
  if (!s) return ''
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
  if (m) return valid(+m[1], +m[2], +m[3])
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s)
  if (m) return valid(+m[3], +m[2], +m[1])
  m = /^(\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s)
  if (m) {
    const y = m[2].length === 2 ? 2000 + +m[2] : +m[2]
    return valid(y, +m[1], lastDay(y, +m[1]))
  }
  return null
}
function valid(y: number, mo: number, d: number): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > lastDay(y, mo)) return null
  return `${y}-${pad(mo)}-${pad(d)}`
}

export interface CsvLine {
  /** Row number in the file (header = 1). */
  row: number
  values: Record<CsvColumn, string>
  problems: string[]
}

export interface CsvResult {
  lines: CsvLine[]
  /** File-level problems (missing columns). */
  errors: string[]
  ignoredColumns: string[]
}

const NUMERIC: CsvColumn[] = ['qty', 'freeQty', 'purchaseRate', 'discountPct', 'gstRate', 'mrp']

/** Reads the file in the browser; the server still validates every line when the draft is saved. */
export function parseReceiptCsv(text: string): CsvResult {
  const table = parseCsv(text)
  if (!table.length) return { lines: [], errors: ['The file is empty.'], ignoredColumns: [] }
  const header = table[0].map((h) => ALIASES[h.toLowerCase().replace(/[^a-z]/g, '')] ?? null)
  const ignoredColumns = table[0].filter((_, i) => !header[i])
  const missing = REQUIRED.filter((c) => !header.includes(c))
  if (missing.length) return { lines: [], errors: [`Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. Download the template to see the format.`], ignoredColumns }
  const lines = table.slice(1, 501).map((cells, i): CsvLine => {
    const values = Object.fromEntries(CSV_COLUMNS.map((c) => [c, ''])) as Record<CsvColumn, string>
    header.forEach((c, k) => {
      if (c) values[c] = (cells[k] ?? '').trim()
    })
    const problems: string[] = []
    for (const c of REQUIRED) if (!values[c]) problems.push(`${c} is empty`)
    for (const c of NUMERIC) {
      if (!values[c]) continue
      const n = Number(values[c].replace(/[₹,\s%]/g, ''))
      if (!Number.isFinite(n)) problems.push(`${c} isn’t a number`)
      else values[c] = String(n)
    }
    for (const c of ['mfgDate', 'expiryDate'] as const) {
      const d = normaliseDate(values[c])
      if (d === null) problems.push(`${c} “${values[c]}” isn’t a date`)
      else values[c] = d
    }
    values.medicineCode = values.medicineCode.toUpperCase()
    return { row: i + 2, values, problems }
  })
  const errors = table.length > 501 ? ['Only the first 500 lines are read.'] : []
  return { lines, errors, ignoredColumns }
}
