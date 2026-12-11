/** Parses CSV text (quoted fields, "" escapes, CRLF, a leading BOM) into rows of cells. Blank lines are dropped.
 * The separator is a comma, or a semicolon / tab when the first line uses that more (regional Excel, billing-software exports). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const s = text.replace(/^﻿/, '')
  const first = (s.split(/\r?\n/).find((l) => l.trim()) ?? '').replace(/"[^"]*"/g, '')
  const sep = [',', ';', '\t'].map((d) => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0]
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === sep) {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  row.push(cell)
  rows.push(row)
  return rows.map((r) => r.map((v) => v.trim())).filter((r) => r.some((v) => v !== ''))
}

/**
 * A text cell a spreadsheet would run as a formula (= + - @, or a leading tab / CR) gets a
 * leading apostrophe, so exported names, notes or codes can't inject formulas. Numbers
 * (including negative ones) pass through as numbers.
 */
/** A delimited-text file (CSV, TSV, a .txt export), by its name or type, or by its bytes when it's neither a zip (.xlsx) nor an old Excel file. */
export function isTextTable(file: File, buf: ArrayBuffer): boolean {
  if (/\.(csv|tsv|txt)$/i.test(file.name) || /^text\//.test(file.type)) return true
  if (/\.xlsx?$/i.test(file.name)) return false
  const b = new Uint8Array(buf.slice(0, 4096))
  return b.length > 0 && !(b[0] === 0x50 && b[1] === 0x4b) && !(b[0] === 0xd0 && b[1] === 0xcf) && !b.includes(0)
}

export function csvSafe(v: string | number): string {
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
}

/** Builds a CSV and hands it to the browser as a real download. Text cells are made formula-safe (csvSafe). */
export function downloadCsv(filename: string, header: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = csvSafe(v)
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const body = [header, ...rows].map((r) => r.map(esc).join(',')).join('\n')
  // BOM so Excel reads ₹ correctly.
  const url = URL.createObjectURL(new Blob(['﻿' + body], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
