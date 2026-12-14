'use client'
import Link from 'next/link'
import { useCallback, useMemo, useState } from 'react'
import { ArrowLeft, CircleAlert, CircleCheck, Download, FilePlus2, PackageCheck, RotateCcw, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { count, date, rupee } from '@/lib/format'
import { cn } from '@/lib/utils'
import { downloadBlob } from '@/lib/xlsx'
import { IMPORT_CHUNK, markRepeats, PORTAL_STOCK_IMPORTS, STORE_STOCK_IMPORTS, type CheckedRow, type ImportResult, type StockImportRow } from '@/services/portal/stock-imports'
import { confirmAction } from '@/store/overlay.store'
import { CountTabs } from '../../kdc-store/ui'
import { askForMedicine } from '../MedicineRequestsScreen'
import { autoAddMedicines, namedDetails, type AutoAddResult, type CatalogueRow } from '@/services/catalogue-import.service'
import { AddMissingMedicines, withExtras, type MissingMedicine } from '../AddMissingMedicines'
import { AutoAddedNote } from '../ReceiptScreen'
import { can } from '@/store/session.store'
import { useStoreCaps, useStoreScope } from '../store-scope'
import { FileDrop } from './FileDrop'
import { fileHash, readStockFile, SheetError, templateBlob, type ReadResult } from './sheet'

type Filter = 'all' | 'ready' | 'warning' | 'error' | 'unmatched'
interface Loaded {
  file: File
  read: ReadResult
  rows: CheckedRow[]
  /** Medicines the file named that the catalogue lacked, added from it when it was read. */
  autoAdded?: AutoAddResult | null
  /** Part of this file is already imported (its rows are gone from here): the rest goes in without the file check. */
  resumed?: boolean
}

const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)

/** Server check + what the browser found while reading: a local problem makes the row an error. */
function merge(read: ReadResult, checked: CheckedRow[]): CheckedRow[] {
  return checked.map((c) => {
    const local = read.local.get(c.row)
    return local ? { ...c, status: 'error', line: null, errors: { ...c.errors, ...local } } : c
  })
}

/** A sheet medicine's identity for "already requested": its name and pack, case-insensitive. */
const medKey = (m: { name: string; pack?: string | null }) => `${m.name.trim()}|${(m.pack ?? '').trim()}`.toLowerCase()

/**
 * Inventory → Import stock: a pharmacy's opening stock from a spreadsheet (the template, or a
 * stock report from its old software). Every row is matched to the KDC+ catalogue and checked
 * before anything changes; only the ready rows are imported, in one go. Once imported, the
 * medicines show as in stock to patients in the app (doctors see the whole catalogue anyway).
 */
export function StockImportScreen() {
  const { kind, href } = useStoreScope()
  const caps = useStoreCaps()
  const imports = kind === 'admin' ? STORE_STOCK_IMPORTS : PORTAL_STOCK_IMPORTS
  const [busy, setBusy] = useState<null | 'reading' | 'checking' | 'importing'>(null)
  const [progress, setProgress] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [done, setDone] = useState<ImportResult | null>(null)
  const [tick, setTick] = useState(0)
  const [adding, setAdding] = useState<MissingMedicine[] | null>(null)
  // Medicines already sent to KDC+ from this screen (name|pack): their rows say so instead of offering to ask again.
  const [requested, setRequested] = useState<ReadonlySet<string>>(() => new Set())
  const markRequested = (meds: { name: string; pack?: string | null }[]) => setRequested((s) => new Set([...s, ...meds.map(medKey)]))
  // KDC+ (with catalogue access) adds them at once; a partner pharmacy asks KDC+.
  const addMode = kind === 'portal' ? ('request' as const) : can('pharmacy.edit') ? ('catalogue' as const) : null
  const fetchHistory = useCallback(() => imports.list(1, 5), [imports])
  const history = useResource(fetchHistory, String(tick))

  const open = async (file: File) => {
    setDone(null)
    setBusy('reading')
    try {
      const read = await readStockFile(file)
      setBusy('checking')
      setProgress(0)
      let checked = await imports.check(read.rows, setProgress)
      // Medicines the catalogue doesn't have are added from the file as it is (nothing to fill in), then the rows are checked again.
      let autoAdded: AutoAddResult | null = null
      const seen = new Set<string>()
      const unknown: CatalogueRow[] = read.rows.flatMap((r) => {
        const c = checked.find((x) => x.row === r.row)
        const key = medKey({ name: r.name ?? '', pack: r.pack })
        if (!r.name || c?.medicine || seen.has(key)) return []
        seen.add(key)
        return [{ row: r.row, name: r.name, ...(r.pack ? { pack: r.pack } : {}), ...namedDetails(r.name, r.pack), ...(r.mrp !== null && r.mrp !== undefined ? { mrp: r.mrp } : {}), ...(r.gstRate !== null && r.gstRate !== undefined ? { gstRate: r.gstRate } : {}), ...read.extras.get(r.row) }]
      })
      if (unknown.length) {
        try {
          autoAdded = await autoAddMedicines(kind === 'portal' ? 'portal' : 'admin', unknown, 'stock')
          if (autoAdded.added.length) checked = await imports.check(read.rows, setProgress)
        } catch {
          autoAdded = null // no permission (or offline): the review offers the other ways
        }
      }
      setLoaded({ file, read, rows: merge(read, checked), autoAdded })
      setFilter('all')
    } catch (e) {
      toast.error(e instanceof SheetError ? e.message : errorText(e))
    } finally {
      setBusy(null)
    }
  }

  /** Re-checks one row after a fix (e.g. picking the right medicine for it). */
  const recheck = async (row: StockImportRow) => {
    if (!loaded) return
    try {
      const [c] = await imports.check([row])
      const rows = loaded.read.rows.map((r) => (r.row === row.row ? row : r))
      setLoaded({ ...loaded, read: { ...loaded.read, rows }, rows: markRepeats(loaded.rows.map((x) => (x.row === row.row ? merge(loaded.read, [c])[0] : x))) })
    } catch (e) {
      toast.error(errorText(e))
    }
  }
  /** After medicines were added to the catalogue: check every row again, so they match. */
  const recheckAll = async () => {
    if (!loaded) return
    try {
      setBusy('checking')
      const checked = await imports.check(loaded.read.rows, setProgress)
      setLoaded({ ...loaded, rows: merge(loaded.read, checked) })
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusy(null)
    }
  }
  const missing = (): MissingMedicine[] => {
    if (!loaded) return []
    const seen = new Set<string>()
    return loaded.rows.flatMap((c) => {
      const src = loaded.read.rows.find((r) => r.row === c.row)
      const key = medKey({ name: src?.name ?? '', pack: src?.pack })
      if (c.medicine || !src?.name || seen.has(key) || loaded.autoAdded?.skipped.some((s) => s.row === c.row) || (addMode === 'request' && requested.has(key))) return []
      seen.add(key)
      return [withExtras({ name: src.name, pack: src.pack ?? '', mrp: src.mrp ?? null, gstRate: src.gstRate ?? null }, loaded.read.extras.get(c.row))]
    })
  }
  const pickMedicine = (c: CheckedRow, code: string) => {
    const row = loaded?.read.rows.find((r) => r.row === c.row)
    if (row) void recheck({ ...row, medicineCode: code })
  }

  const counts = useMemo(() => {
    const rows = loaded?.rows ?? []
    // Rows the server already declined to add (e.g. no MRP): their own problem says why; nothing to ask KDC+ for.
    const declined = new Set(loaded?.autoAdded?.skipped.map((s) => s.row) ?? [])
    return {
      askable: rows.filter((r) => !r.medicine && !declined.has(r.row)).length,
      all: rows.length,
      ready: rows.filter((r) => r.line).length,
      warning: rows.filter((r) => r.status === 'warning').length,
      error: rows.filter((r) => r.status === 'error').length,
      unmatched: rows.filter((r) => !r.medicine).length,
      packs: rows.reduce((t, r) => t + (r.line?.qty ?? 0), 0),
      value: rows.reduce((t, r) => t + (r.line ? r.line.qty * r.line.purchaseRate : 0), 0),
    }
  }, [loaded])
  const shown = (loaded?.rows ?? []).filter((r) => (filter === 'all' ? true : filter === 'ready' ? r.line : filter === 'unmatched' ? !r.medicine : r.status === filter))

  const run = async (allowDuplicate = false) => {
    if (!loaded) return
    const lines = loaded.rows.flatMap((r) => (r.line ? [r.line] : []))
    setBusy('importing')
    setProgress(0)
    const hash = await fileHash(loaded.file)
    const total: ImportResult = { code: '', lines: 0, newBatches: 0, packs: 0, value: 0, medicines: 0 }
    let sent = 0
    try {
      for (let i = 0; i < lines.length; i += IMPORT_CHUNK) {
        // The file's fingerprint goes with the first part only (it guards against importing the same file twice).
        const r = await imports.importLines({ fileName: loaded.file.name, fileHash: i === 0 && !loaded.resumed ? hash : null, allowDuplicate, lines: lines.slice(i, i + IMPORT_CHUNK) })
        sent = Math.min(lines.length, i + IMPORT_CHUNK)
        total.code ||= r.code
        total.lines += r.lines
        total.newBatches += r.newBatches
        total.packs += r.packs
        total.value += r.value
        total.medicines += r.medicines
        setProgress(Math.min(lines.length, i + IMPORT_CHUNK))
      }
      setDone(total)
      setLoaded(null)
      setTick((n) => n + 1)
      toast.success(`${count(total.lines)} row${total.lines === 1 ? '' : 's'} imported`)
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && !allowDuplicate && total.lines === 0 && !loaded.resumed) {
        confirmAction({ title: 'This file was imported before', description: `${e.message} Import it again only if this is genuinely more stock.`, confirmLabel: 'Import again', destructive: true, onConfirm: () => run(true) })
      } else toast.error(total.lines ? `Imported ${count(total.lines)} rows, then stopped: ${errorText(e)} Import again to add only the remaining rows.` : errorText(e))
      if (sent) {
        // Drop the imported rows, so importing again adds only the rest (never the same stock twice).
        const imported = new Set(lines.slice(0, sent).map((l) => l.row))
        setLoaded({ ...loaded, read: { ...loaded.read, rows: loaded.read.rows.filter((r) => !imported.has(r.row)) }, rows: loaded.rows.filter((r) => !imported.has(r.row)), resumed: true })
        setTick((n) => n + 1)
      }
    } finally {
      setBusy(null)
    }
  }

  const template = () => downloadBlob('KDC+ opening stock template.xlsx', templateBlob(today()))

  return (
    <>
      <PageHeader
        title="Import stock"
        description="Add your opening stock from a spreadsheet: one row per batch. Each row is matched to the KDC+ catalogue and checked before anything is added."
        actions={
          <Button asChild variant="secondary">
            <Link href={href('/inventory')}>
              <ArrowLeft />
              Inventory
            </Link>
          </Button>
        }
      />

      {!caps.adjust ? (
        <Panel>
          <EmptyState title="You can’t import stock" body="Importing opening stock needs the Inventory “approve” permission. Ask the store owner." />
        </Panel>
      ) : done ? (
        <Panel>
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-vital-50 text-vital-600">
              <PackageCheck className="size-6" />
            </span>
            <div className="text-h4 font-semibold text-ink-900">Stock imported{done.code ? ` (${done.code})` : ''}</div>
            <p className="max-w-lg text-body-sm text-ink-500">
              {count(done.lines)} row{done.lines === 1 ? '' : 's'}: {count(done.packs)} pack{done.packs === 1 ? '' : 's'} of {count(done.medicines)} medicine{done.medicines === 1 ? '' : 's'}, {count(done.newBatches)} new batch{done.newBatches === 1 ? '' : 'es'}, worth {rupee(done.value)} at purchase rate. They are in stock for patients now; set reorder levels from Inventory.
            </p>
            <div className="flex gap-2">
              <Button asChild>
                <Link href={href('/inventory')}>Open inventory</Link>
              </Button>
              <Button variant="secondary" onClick={() => setDone(null)}>
                <FilePlus2 />
                Import another file
              </Button>
            </div>
          </div>
        </Panel>
      ) : !loaded ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <Panel title="1. Fill the template, 2. upload it" description="Use our template, or upload a stock report from your old software (Marg, GoFrugal and similar): common column names like Item Name, Batch, Exp, Qty, P.Rate, MRP are recognised.">
            {busy === 'checking' ? (
              <div className="rounded-[14px] bg-ink-50/60 px-6 py-10 text-center text-body-sm text-ink-600">Checking rows against the KDC+ catalogue… {progress ? `${count(progress)} done` : ''}</div>
            ) : (
              <FileDrop onFile={(f) => void open(f)} busy={busy === 'reading'} hint="Up to 10,000 rows. Nothing is added until you review and confirm." />
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={template}>
                <Download />
                Download template
              </Button>
              <span className="text-caption text-ink-400">Required: medicine name, batch no., expiry, qty (packs), purchase rate.</span>
            </div>
          </Panel>
          <Panel title="Recent imports">
            {history.data?.rows.length ? (
              <ul className="divide-y divide-ink-50">
                {history.data.rows.map((h) => (
                  <li key={h.code} className="py-2 text-body-sm">
                    <div className="flex justify-between gap-2">
                      <span className="tnum font-medium text-ink-800">{h.code}</span>
                      <span className="text-caption text-ink-400">{date(h.createdAt)}</span>
                    </div>
                    <div className="truncate text-caption text-ink-500">
                      {h.fileName ?? 'Spreadsheet'} · {count(h.lines)} rows · {count(h.packs)} packs{h.value !== null ? ` · ${rupee(h.value)}` : ''}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body-sm text-ink-400">{history.loading ? 'Loading…' : 'None yet.'}</p>
            )}
          </Panel>
        </div>
      ) : (
        <Panel
          flush
          title={loaded.file.name}
          description={`${count(counts.all)} rows read${loaded.read.sheetName ? ` from “${loaded.read.sheetName}”` : ''}. Columns used: ${loaded.read.mapped.map((m) => m.header).join(', ')}${loaded.read.ignored.length ? `; ignored: ${loaded.read.ignored.join(', ')}` : ''}.`}
          actions={
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setLoaded(null)} disabled={busy !== null}>
                <RotateCcw />
                Choose another file
              </Button>
              <Button variant="success" onClick={() => void run()} disabled={!counts.ready || busy !== null}>
                {busy === 'importing' ? `Importing… ${count(progress)}/${count(counts.ready)}` : `Accept: import ${count(counts.ready)} row${counts.ready === 1 ? '' : 's'}`}
              </Button>
            </div>
          }
        >
          {loaded.autoAdded?.added.length || loaded.autoAdded?.skipped.length ? <div className="mx-4 mt-3"><AutoAddedNote result={loaded.autoAdded} portal={kind === 'portal'} doc="stock file" /></div> : null}
          {counts.askable && addMode ? (
            <div className="mx-4 mt-3 flex flex-wrap items-center gap-3 rounded-tile bg-caution-50 px-4 py-3 ring-1 ring-caution-100">
              <TriangleAlert className="size-4 shrink-0 text-caution-600" aria-hidden />
              <p className="min-w-0 flex-1 text-body-sm text-ink-700">
                <span className="font-semibold text-ink-900">{count(counts.askable)} row{counts.askable === 1 ? '' : 's'} name{counts.askable === 1 ? 's' : ''} a medicine not in the KDC+ catalogue.</span>{' '}
                {addMode === 'catalogue' ? 'Add them here, and the rows are checked again.' : 'Send them to KDC+ in one go; once approved, upload the file again. The ready rows can be imported now.'}
              </p>
              {missing().length ? (
                <Button size="sm" onClick={() => setAdding(missing())}>{addMode === 'catalogue' ? `Add ${count(missing().length)} missing medicine${missing().length === 1 ? '' : 's'}` : `Ask KDC+ to add ${count(missing().length)}`}</Button>
              ) : (
                <span className="text-caption font-medium text-ink-500">Requested from KDC+</span>
              )}
            </div>
          ) : null}
          {addMode ? <AddMissingMedicines medicines={adding ?? []} mode={addMode} source="stock" open={Boolean(adding)} onClose={() => setAdding(null)} onAdded={addMode === 'catalogue' ? recheckAll : () => markRequested(adding ?? [])} /> : null}
          <div className="px-4 pt-3">
            <CountTabs<Filter>
              label="Rows"
              value={filter}
              onChange={setFilter}
              tabs={[
                { key: 'all', label: 'All', count: counts.all },
                { key: 'ready', label: 'Ready', count: counts.ready },
                { key: 'warning', label: 'Check', count: counts.warning, tone: 'warn' },
                { key: 'error', label: 'Problems', count: counts.error, tone: 'alert' },
                { key: 'unmatched', label: 'Not in catalogue', count: counts.unmatched, tone: 'warn' },
              ]}
            />
          </div>
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full text-body-sm">
              <thead className="text-left text-caption text-ink-400">
                <tr className="border-b border-ink-50">
                  <th className="px-4 py-2 font-medium">Row</th>
                  <th className="px-2 py-2 font-medium">Medicine</th>
                  <th className="px-2 py-2 font-medium">Batch</th>
                  <th className="px-2 py-2 font-medium">Expiry</th>
                  <th className="px-2 py-2 text-right font-medium">Qty</th>
                  <th className="px-2 py-2 text-right font-medium">Rate</th>
                  <th className="px-2 py-2 text-right font-medium">MRP</th>
                  <th className="px-4 py-2 font-medium">Check</th>
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, 500).map((c) => {
                  const src = loaded.read.rows.find((r) => r.row === c.row)
                  return (
                    <tr key={c.row} className={cn('border-b border-ink-50 align-top', c.status === 'error' && 'bg-critical-50/40')}>
                      <td className="tnum px-4 py-2 text-ink-400">{c.row}</td>
                      <td className="max-w-[280px] px-2 py-2">
                        {c.medicine ? (
                          <>
                            <div className="font-medium text-ink-800">{c.medicine.name}</div>
                            <div className="text-caption text-ink-400">
                              {c.medicine.pack} · {c.medicine.code}
                              {c.match === 'similar' ? ` (sheet: ${src?.name ?? '—'})` : ''}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="font-medium text-ink-800">{src?.name ?? src?.medicineCode ?? '—'}</div>
                            <div className="text-caption text-ink-400">{src?.pack ?? ''}</div>
                            {c.candidates.length ? (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {c.candidates.slice(0, 3).map((m) => (
                                  <Button key={m.code} size="sm" variant="secondary" onClick={() => pickMedicine(c, m.code)}>
                                    Use {m.name} ({m.pack})
                                  </Button>
                                ))}
                              </div>
                            ) : kind === 'portal' && src?.name && requested.has(medKey({ name: src.name, pack: src.pack })) ? (
                              <p className="mt-1 text-caption font-medium text-ink-500">Requested from KDC+: upload the file again once it’s added</p>
                            ) : kind === 'portal' && src?.name ? (
                              <Button size="sm" variant="ghost" className="mt-1 -ml-2 text-brand-700" onClick={() => void askForMedicine(() => markRequested([{ name: src.name ?? '', pack: src.pack }]), { name: src.name ?? '', pack: src.pack ?? '', mrp: src.mrp ?? undefined, price: src.mrp ?? undefined, gstRate: src.gstRate })}>
                                Ask KDC+ to add it
                              </Button>
                            ) : null}
                          </>
                        )}
                      </td>
                      <td className="tnum px-2 py-2">{c.line?.batchNo ?? src?.batchNo ?? '—'}</td>
                      <td className="tnum px-2 py-2 whitespace-nowrap">{c.line?.expiryDate ? date(c.line.expiryDate) : (src?.expiryDate ?? '—')}</td>
                      <td className="tnum px-2 py-2 text-right">{c.line?.qty ?? src?.qty ?? '—'}</td>
                      <td className="tnum px-2 py-2 text-right">{(c.line?.purchaseRate ?? src?.purchaseRate) !== null && (c.line?.purchaseRate ?? src?.purchaseRate) !== undefined ? `₹${c.line?.purchaseRate ?? src?.purchaseRate}` : '—'}</td>
                      <td className="tnum px-2 py-2 text-right">{c.line?.mrp ?? src?.mrp ? `₹${c.line?.mrp ?? src?.mrp}` : '—'}</td>
                      <td className="max-w-[320px] px-4 py-2">
                        <RowCheck c={c} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {!shown.length ? <EmptyState title="No rows here" /> : shown.length > 500 ? <p className="px-4 py-3 text-caption text-ink-400">Showing the first 500 of {count(shown.length)} rows. All of them are imported.</p> : null}
          </div>
          <div className="border-t border-ink-50 px-4 py-3 text-caption text-ink-500">
            Ready: {count(counts.ready)} rows, {count(counts.packs)} packs, {rupee(counts.value)} at purchase rate.
          </div>
        </Panel>
      )}
    </>
  )
}

function RowCheck({ c }: { c: CheckedRow }) {
  const errors = Object.values(c.errors)
  if (errors.length)
    return (
      <div className="flex gap-1.5 text-critical-700">
        <CircleAlert className="mt-0.5 size-4 shrink-0" />
        <span>{errors.join(' · ')}</span>
      </div>
    )
  if (c.warnings.length)
    return (
      <div className="flex gap-1.5 text-gold-700">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" />
        <span>{c.warnings.join(' · ')}</span>
      </div>
    )
  return (
    <div className="flex items-center gap-1.5 text-vital-700">
      <CircleCheck className="size-4" />
      Ready
    </div>
  )
}
