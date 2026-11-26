/** Parses CSV text (quoted fields, "" escapes, CRLF, a leading BOM) into rows of cells. Blank lines are dropped. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const s = text.replace(/^﻿/, '')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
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
