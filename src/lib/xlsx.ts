// A small XLSX reader and writer for the browser: an .xlsx file is a zip of XML parts,
// unzipped/zipped with fflate and read with the browser's DOMParser. It reads the
// values of one worksheet (text, numbers, booleans, dates by cell format) and writes
// simple styled workbooks (header styles, column widths and formats, frozen header,
// list/number validation). Formulas are read as their cached values, never run.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

/** A cell as read: text, number, boolean, a date as YYYY-MM-DD, or empty. */
export type Cell = string | number | boolean | null

export interface Sheet {
  name: string
  rows: Cell[][]
  /** With `pictures`: the first picture on each row (0-based), floating over the cells or placed in one. */
  pictures?: Map<number, Uint8Array>
}

/** Refuse archives that would expand past this (a zip bomb, or not a stock sheet). */
const MAX_UNZIPPED = 60 * 1024 * 1024
const MAX_PICTURES = 300 * 1024 * 1024

export class XlsxError extends Error {}

/**
 * A number typed or exported into a cell: "₹12.00", "Rs. 12", "INR 1,250.50", "12.00/-", "5%" →
 * the number. Currency signs that a font couldn't draw (exported as "■12.00") are ignored too:
 * any non-digit text before or after one number is dropped. NaN when it isn't one number.
 */
export function cellNumber(v: string | number): number {
  if (typeof v === 'number') return v
  const s = v.replace(/[\s,\u00a0]/g, '')
  const m = /^[^\d-]*?(-?\d+(?:\.\d+)?)[^\d]*$/.exec(s)
  return m ? Number(m[1]) : NaN
}

/** A GST rate as written: 5, "5%", or 0.05 (a cell formatted as % that lost its format). */
export function gstPercent(n: number): number {
  return n > 0 && n < 1 ? Math.round(n * 10000) / 100 : n
}

const parse = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml')
/** Elements by local name, whatever namespace prefix the writer used. */
const all = (n: Document | Element, name: string) => Array.from(n.getElementsByTagNameNS('*', name))
const first = (n: Document | Element, name: string) => all(n, name)[0] ?? null

const colIndex = (ref: string) => {
  let n = 0
  for (const ch of ref.replace(/\d+$/, '').toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}
const colName = (i: number) => {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

/** Built-in number formats that are dates (ECMA-376 18.8.30). */
const DATE_FORMAT_IDS = new Set([14, 15, 16, 17, 22, 27, 30, 36, 45, 46, 47, 50, 57])
const isDateFormat = (code: string) => /[dmy]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''))
/** A month-and-year format with no day ("mmm-yy", "mm/yyyy"): built-in 17, or a custom code with m and y but no d, h or s. */
const isMonthFormat = (id: number, code?: string) => {
  if (id === 17) return true
  const c = code?.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '') ?? ''
  return /m/i.test(c) && /y/i.test(c) && !/[dhs]/i.test(c)
}

/** Excel's serial day as MM/YYYY: a cell that shows only month and year (an expiry like "May-28" is stored as 1 May). */
function serialToMonth(serial: number): string | null {
  const d = serialToDate(serial)
  return d ? `${d.slice(5, 7)}/${d.slice(0, 4)}` : null
}

/** Excel's serial day (1900 system) as YYYY-MM-DD. */
export function serialToDate(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2958465) return null
  const ms = Math.round((serial - 25569) * 86400_000) // 25569 = days from 1899-12-30 to 1970-01-01
  return new Date(ms).toISOString().slice(0, 10)
}

/**
 * Reads every worksheet's cell values. Throws XlsxError for a file that isn't a
 * readable .xlsx (an old .xls, a password-protected file, a broken zip).
 */
export function readXlsx(data: ArrayBuffer, opts: { pictures?: boolean } = {}): Sheet[] {
  const bytes = new Uint8Array(data)
  if (!bytes.length) throw new XlsxError('The file is empty. Choose the saved spreadsheet and upload it again.')
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new XlsxError('This is an old Excel 97–2003 (.xls) or a password-protected file. Open it in Excel, remove any password and save it as .xlsx (Excel Workbook).')
    throw new XlsxError('This isn’t an Excel .xlsx file.')
  }
  let total = 0
  let pictureBytes = 0
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        if (/^xl\/media\//.test(f.name)) {
          if (!opts.pictures) return false
          pictureBytes += f.originalSize
          if (pictureBytes > MAX_PICTURES) throw new XlsxError('The pictures in this file add up to more than 300 MB. Compress them in Excel (Picture Format → Compress Pictures) or split the file.')
          return true
        }
        total += f.originalSize
        if (total > MAX_UNZIPPED) throw new XlsxError('This file is too large to read in the browser. Split it into smaller sheets.')
        return (f.name.startsWith('xl/') && f.name.endsWith('.xml')) || f.name.endsWith('.rels')
      },
    })
  } catch (e) {
    if (e instanceof XlsxError) throw e
    throw new XlsxError('The file couldn’t be opened. Save it again from Excel as .xlsx and retry.')
  }
  const text = (path: string) => (files[path] ? strFromU8(files[path]) : null)
  const workbook = text('xl/workbook.xml')
  if (!workbook) throw new XlsxError('No workbook in this file. Save it again from Excel as .xlsx.')

  const shared = (() => {
    const xml = text('xl/sharedStrings.xml')
    if (!xml) return [] as string[]
    return all(parse(xml), 'si').map((si) => all(si, 't').map((t) => t.textContent ?? '').join(''))
  })()

  const pctStyles = new Set<number>()
  const monthStyles = new Set<number>()
  const dateStyles = (() => {
    const xml = text('xl/styles.xml')
    const out = new Set<number>()
    if (!xml) return out
    const doc = parse(xml)
    const custom = new Map(all(doc, 'numFmt').map((f) => [Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') ?? '']))
    const xfs = first(doc, 'cellXfs')
    if (!xfs) return out
    Array.from(xfs.children).forEach((xf, i) => {
      const id = Number(xf.getAttribute('numFmtId') ?? 0)
      if (DATE_FORMAT_IDS.has(id) || (custom.has(id) && isDateFormat(custom.get(id)!))) {
        out.add(i)
        if (isMonthFormat(id, custom.get(id))) monthStyles.add(i)
      }
      // Percent formats (built-in 9 and 10, or a custom one with %): the cell holds 0.05 for "5%".
      else if (id === 9 || id === 10 || (custom.has(id) && /%/.test(custom.get(id)!.replace(/"[^"]*"|\\./g, '')))) pctStyles.add(i)
    })
    return out
  })()

  const rels = new Map(all(parse(text('xl/_rels/workbook.xml.rels') ?? '<r/>'), 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target') ?? '']))
  return all(parse(workbook), 'sheet').flatMap((s) => {
    const rid = s.getAttribute('r:id') ?? s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
    const target = rels.get(rid ?? '')
    if (!target) return []
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`
    const xml = text(path)
    if (!xml) return []
    const doc = parse(xml)
    return [{ name: s.getAttribute('name') ?? 'Sheet', rows: readSheet(doc, shared, dateStyles, pctStyles, monthStyles), ...(opts.pictures ? { pictures: readPictures(files, path, doc) } : {}) }]
  })
}

/** A part's relationships: id → the path of the part it points at. */
function relsOf(files: Record<string, Uint8Array>, part: string): Map<string, string> {
  const dir = part.slice(0, part.lastIndexOf('/') + 1)
  const rels = files[`${dir}_rels/${part.slice(dir.length)}.rels`]
  if (!rels) return new Map()
  // Targets are relative to the part ("../media/image1.png") or absolute ("/xl/media/image1.png").
  return new Map(all(parse(strFromU8(rels)), 'Relationship').map((r) => [r.getAttribute('Id') ?? '', new URL(r.getAttribute('Target') ?? '', `http://x/${dir}`).pathname.slice(1)]))
}
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const EMU_PER_POINT = 12_700

/** shortcut: Excel's two ways only (floating, "Place in Cell"); WPS Office's own in-cell pictures (DISPIMG) aren't read, add xl/cellimages.xml if pharmacies use them. */
function readPictures(files: Record<string, Uint8Array>, sheetPath: string, sheet: Document): Map<number, Uint8Array> {
  const out = new Map<number, Uint8Array>()
  const put = (row: number, path: string | undefined) => {
    if (path && files[path] && !out.has(row)) out.set(row, files[path])
  }

  // "Place in Cell": the cell's vm → metadata → rich value → relationship → picture.
  const xml = (path: string) => (files[path] ? parse(strFromU8(files[path])) : null)
  const [metadata, values, structures, valueRels] = [xml('xl/metadata.xml'), xml('xl/richData/rdrichvalue.xml'), xml('xl/richData/rdrichvaluestructure.xml'), xml('xl/richData/richValueRel.xml')]
  if (metadata && values && structures && valueRels) {
    const cellMeta = first(metadata, 'valueMetadata')
    const cellBlocks = cellMeta ? all(cellMeta, 'bk') : []
    const rich = all(metadata, 'futureMetadata').find((f) => f.getAttribute('name') === 'XLRICHVALUE')
    const richIndex = rich ? all(rich, 'rvb').map((b) => Number(b.getAttribute('i'))) : []
    const rvs = all(values, 'rv')
    const keys = all(structures, 's').map((s) => all(s, 'k').map((k) => k.getAttribute('n')))
    const relIds = all(valueRels, 'rel').map((r) => r.getAttributeNS(REL_NS, 'id') ?? '')
    const targets = relsOf(files, 'xl/richData/richValueRel.xml')
    for (const c of all(sheet, 'c')) {
      const vm = Number(c.getAttribute('vm'))
      const record = vm ? cellBlocks[vm - 1] && first(cellBlocks[vm - 1], 'rc') : null
      const rv = record ? rvs[richIndex[Number(record.getAttribute('v'))]] : undefined
      const at = rv ? (keys[Number(rv.getAttribute('s'))] ?? []).indexOf('_rvRel:LocalImageIdentifier') : -1
      if (at < 0) continue
      put(Number((c.getAttribute('r') ?? '').replace(/^\D+/, '')) - 1, targets.get(relIds[Number(all(rv!, 'v')[at]?.textContent)] ?? ''))
    }
  }

  // Floating pictures: on the row their top edge is in, or the next one when they only start in its lower half.
  const defaultHeight = Number(first(sheet, 'sheetFormatPr')?.getAttribute('defaultRowHeight')) || 15
  const heights = new Map(all(sheet, 'row').map((r) => [Number(r.getAttribute('r')) - 1, Number(r.getAttribute('ht')) || defaultHeight]))
  const num = (n: Element | null, name: string) => Number((n && first(n, name)?.textContent) || 0)
  const drawingId = first(sheet, 'drawing')?.getAttributeNS(REL_NS, 'id')
  const drawing = drawingId ? relsOf(files, sheetPath).get(drawingId) : undefined
  if (drawing && files[drawing]) {
    const targets = relsOf(files, drawing)
    const doc = parse(strFromU8(files[drawing]))
    for (const a of [...all(doc, 'twoCellAnchor'), ...all(doc, 'oneCellAnchor')]) {
      const from = first(a, 'from')
      const id = first(a, 'blip')?.getAttributeNS(REL_NS, 'embed')
      if (!from || !id) continue
      const row = num(from, 'row')
      const top = num(from, 'rowOff')
      const height = (heights.get(row) ?? defaultHeight) * EMU_PER_POINT
      const to = first(a, 'to')
      const runsOver = to ? num(to, 'row') > row : top + Number(first(a, 'ext')?.getAttribute('cy') ?? 0) > height
      put(top > height / 2 && runsOver ? row + 1 : row, targets.get(id))
    }
  }
  return out
}

/** Far beyond any sheet we take (imports stop at 2,000 rows), but small enough that a crafted row or column number can't exhaust the tab. */
const MAX_SHEET_ROWS = 100_000
const MAX_SHEET_COLS = 1_000
const TOO_BIG = 'The sheet is too big to read. Keep only the table (up to 1,000 columns and 100,000 rows) and try again.'

function readSheet(doc: Document, shared: string[], dateStyles: Set<number>, pctStyles: Set<number> = new Set(), monthStyles: Set<number> = new Set()): Cell[][] {
  const rows: Cell[][] = []
  for (const r of all(doc, 'row')) {
    const at = Number(r.getAttribute('r')) - 1
    if (at >= MAX_SHEET_ROWS || rows.length >= MAX_SHEET_ROWS) throw new XlsxError(TOO_BIG)
    const row: Cell[] = []
    let next = 0
    for (const c of all(r, 'c')) {
      const ref = c.getAttribute('r')
      const i = ref ? colIndex(ref) : next
      if (i >= MAX_SHEET_COLS) throw new XlsxError(TOO_BIG)
      next = i + 1
      const t = c.getAttribute('t')
      const v = first(c, 'v')?.textContent ?? null
      let value: Cell = null
      if (t === 's') value = v === null ? null : (shared[Number(v)] ?? null)
      else if (t === 'inlineStr') value = all(c, 't').map((x) => x.textContent ?? '').join('')
      else if (t === 'str') value = v
      else if (t === 'b') value = v === '1'
      else if (t === 'e') value = null
      else if (v !== null && v !== '') {
        const n = Number(v)
        const style = Number(c.getAttribute('s') ?? -1)
        // A %-formatted cell shows what the user typed (5%), so read it that way: 5, not 0.05.
        // A month-only date reads as MM/YYYY, so the importers apply their month rule (expiry: month end; mfg: the 1st).
        value = Number.isFinite(n) ? (monthStyles.has(style) ? serialToMonth(n) : dateStyles.has(style) ? serialToDate(n) : pctStyles.has(style) ? Math.round(n * 1e8) / 1e6 : n) : v
      }
      if (typeof value === 'string') value = value.trim() || null
      row[i] = value
    }
    for (let k = 0; k < row.length; k++) if (row[k] === undefined) row[k] = null
    rows[Number.isFinite(at) && at >= 0 ? at : rows.length] = row
  }
  for (let k = 0; k < rows.length; k++) if (!rows[k]) rows[k] = []
  return rows
}

/* ------------------------------------------------------------------ writing */

export type CellStyle = 'header' | 'headerOptional' | 'title' | 'note' | 'example' | 'date' | 'money' | 'int' | 'text' | 'bold'
const STYLE_ID: Record<CellStyle | 'default', number> = { default: 0, header: 1, headerOptional: 2, title: 3, note: 4, example: 5, date: 6, money: 7, int: 8, text: 9, bold: 10 }

export interface WriteColumn {
  width: number
  /** Format for the whole column's data cells. */
  style?: Extract<CellStyle, 'date' | 'money' | 'int' | 'text'>
}

export interface WriteSheet {
  name: string
  columns?: WriteColumn[]
  rows: (Cell | { v: Cell; s: CellStyle })[][]
  /** The table's header row (1-based): rows down to it stay visible while scrolling, with filter buttons on it; validations start below it. */
  headerRow?: number
  /** Data validation below the header row of a column: a fixed list, or whole numbers from a minimum. */
  validations?: ({ col: number; list: (string | number)[]; prompt?: string } | { col: number; wholeFrom: number; prompt?: string } | { col: number; decimalFrom: number; prompt?: string } | { col: number; dateAfter: string; prompt?: string })[]
  /** Rows the validations and column formats cover. */
  dataRows?: number
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const dateSerial = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86400_000) + 25569

function sheetXml(s: WriteSheet): string {
  const rows = s.rows
    .map((row, ri) => {
      const cells = row
        .map((raw, ci) => {
          if (raw === null || raw === undefined) return ''
          const { v, s: st } = typeof raw === 'object' && raw !== null ? raw : { v: raw, s: undefined }
          if (v === null || v === '') return st ? `<c r="${colName(ci)}${ri + 1}" s="${STYLE_ID[st]}"/>` : ''
          const ref = `${colName(ci)}${ri + 1}`
          const sAttr = st ? ` s="${STYLE_ID[st]}"` : ''
          if (typeof v === 'number') return `<c r="${ref}"${sAttr}><v>${v}</v></c>`
          if (typeof v === 'boolean') return `<c r="${ref}"${sAttr} t="b"><v>${v ? 1 : 0}</v></c>`
          if (st === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return `<c r="${ref}"${sAttr}><v>${dateSerial(v)}</v></c>`
          return `<c r="${ref}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`
        })
        .join('')
      return `<row r="${ri + 1}">${cells}</row>`
    })
    .join('')
  const head = s.headerRow ?? 1
  const last = head + Math.max(1, s.dataRows ?? 2000)
  const cols = s.columns?.length
    ? `<cols>${s.columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"${c.style ? ` style="${STYLE_ID[c.style]}"` : ''}/>`).join('')}</cols>`
    : ''
  const views = s.headerRow
    ? `<sheetViews><sheetView workbookViewId="0" tabSelected="1"><pane ySplit="${head}" topLeftCell="A${head + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${head + 1}" sqref="A${head + 1}"/></sheetView></sheetViews>`
    : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>'
  const filter = s.headerRow && s.columns?.length ? `<autoFilter ref="A${head}:${colName(s.columns.length - 1)}${head}"/>` : ''
  const dv = s.validations?.length
    ? `<dataValidations count="${s.validations.length}">${s.validations
        .map((v) => {
          const sqref = `${colName(v.col)}${head + 1}:${colName(v.col)}${last}`
          const prompt = v.prompt ? ` showInputMessage="1" promptTitle="Tip" prompt="${esc(v.prompt.slice(0, 250))}"` : ''
          if ('list' in v) return `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Not allowed" error="Choose from the list"${prompt} sqref="${sqref}"><formula1>"${v.list.join(',')}"</formula1></dataValidation>`
          if ('wholeFrom' in v) return `<dataValidation type="whole" operator="greaterThanOrEqual" allowBlank="1" showErrorMessage="1" errorTitle="Whole number" error="Enter a whole number of at least ${v.wholeFrom}"${prompt} sqref="${sqref}"><formula1>${v.wholeFrom}</formula1></dataValidation>`
          if ('decimalFrom' in v) return `<dataValidation type="decimal" operator="greaterThanOrEqual" allowBlank="1" showErrorMessage="1" errorTitle="Number" error="Enter a number of at least ${v.decimalFrom}"${prompt} sqref="${sqref}"><formula1>${v.decimalFrom}</formula1></dataValidation>`
          return `<dataValidation type="date" operator="greaterThan" allowBlank="1" showErrorMessage="1" errorTitle="Date" error="Enter a date (DD-MM-YYYY) after today"${prompt} sqref="${sqref}"><formula1>${dateSerial(v.dateAfter)}</formula1></dataValidation>`
        })
        .join('')}</dataValidations>`
    : ''
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${views}<sheetFormatPr defaultRowHeight="16"/>${cols}<sheetData>${rows}</sheetData>${filter}${dv}</worksheet>`
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="dd\\-mm\\-yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00"/></numFmts>
<fonts count="6"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF0B2440"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF475569"/><name val="Calibri"/></font><font><i/><sz val="11"/><color rgb="FF64748B"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0068C8"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF64748B"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="11">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="4" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

/** Builds an .xlsx file from sheets (the first is the active one). */
export function writeXlsx(sheets: WriteSheet[]): Blob {
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    ),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${sheets.some((s) => s.headerRow && s.columns?.length) ? `<definedNames>${sheets.map((s, i) => (s.headerRow && s.columns?.length ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(s.name.slice(0, 31))}'!$A$${s.headerRow}:$${colName(s.columns.length - 1)}$${s.headerRow}</definedName>` : '')).join('')}</definedNames>` : ''}</workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
    'xl/styles.xml': strToU8(STYLES),
  }
  sheets.forEach((s, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(s))))
  const zipped = zipSync(files, { level: 6 })
  return new Blob([zipped as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

/** Hands a Blob to the browser as a download. */
export function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
