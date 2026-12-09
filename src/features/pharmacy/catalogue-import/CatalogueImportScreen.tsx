'use client'
import { useMemo, useState } from 'react'
import { CircleAlert, CircleCheck, Download, FilePlus2, PackageCheck, RotateCcw, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, PageHeader, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { ApiError, errorText } from '@/lib/api/errors'
import { count } from '@/lib/format'
import { cn } from '@/lib/utils'
import { downloadBlob } from '@/lib/xlsx'
import { checkCatalogue, importCatalogue, type CatalogueCheck, type CatalogueCheckedRow, type CatalogueImportResult, type CatalogueRow } from '@/services/catalogue-import.service'
import { confirmAction } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import { CountTabs } from '../../kdc-store/ui'
import { FileDrop } from '../../pharmacy-portal/stock-import/FileDrop'
import { readCatalogueFile, SheetError, templateBlob, type ReadResult } from './sheet'

type Filter = 'all' | 'create' | 'update' | 'unchanged' | 'error' | 'warning'
const ACTION_LABEL: Record<CatalogueCheckedRow['action'], string> = { create: 'New', update: 'Update', unchanged: 'No change', error: 'Problem' }
const ACTION_TONE: Record<CatalogueCheckedRow['action'], string> = { create: 'bg-brand-50 text-brand-700', update: 'bg-violet-50 text-violet-700', unchanged: 'bg-ink-50 text-ink-500', error: 'bg-critical-50 text-critical-700' }

/**
 * Pharmacy → Import medicines: adds medicines to the shared KDC+ catalogue from a spreadsheet.
 * The whole file is checked first (nothing changes); it imports only when no row has a problem,
 * all in one go. New medicines appear in the doctors' prescribing search at once, and to patients
 * as soon as a pharmacy has them in stock.
 */
export function CatalogueImportScreen() {
  const allowed = can('pharmacy.edit')
  const [busy, setBusy] = useState<null | 'reading' | 'checking' | 'importing'>(null)
  const [file, setFile] = useState<File | null>(null)
  const [read, setRead] = useState<ReadResult | null>(null)
  const [check, setCheck] = useState<CatalogueCheck | null>(null)
  const [updateExisting, setUpdateExisting] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [done, setDone] = useState<CatalogueImportResult | null>(null)

  const runCheck = async (rows: CatalogueRow[], update: boolean) => {
    setBusy('checking')
    try {
      setCheck(await checkCatalogue(rows, update))
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusy(null)
    }
  }
  const open = async (f: File) => {
    setDone(null)
    setBusy('reading')
    try {
      const r = await readCatalogueFile(f)
      setFile(f)
      setRead(r)
      setFilter('all')
      await runCheck(r.rows, updateExisting)
    } catch (e) {
      toast.error(e instanceof SheetError ? e.message : errorText(e))
      setBusy(null)
    }
  }
  const toggleUpdate = (v: boolean) => {
    setUpdateExisting(v)
    if (read) void runCheck(read.rows, v)
  }
  const reset = () => (setFile(null), setRead(null), setCheck(null))

  const s = check?.summary
  const toChange = s ? s.create + s.update : 0
  const run = async () => {
    if (!read) return
    setBusy('importing')
    try {
      const r = await importCatalogue(read.rows, updateExisting)
      setDone(r)
      reset()
      toast.success(`${count(r.created)} added, ${count(r.updated)} updated`)
    } catch (e) {
      // Something changed since the check (e.g. a pharmacy received stock): show the rows again.
      if (e instanceof ApiError && e.errorCode === 'import_rows_invalid') void runCheck(read.rows, updateExisting)
      toast.error(errorText(e))
    } finally {
      setBusy((b) => (b === 'importing' ? null : b))
    }
  }
  const confirmRun = () =>
    confirmAction({
      title: `Import ${count(toChange)} medicine${toChange === 1 ? '' : 's'}?`,
      description: [s?.create ? `${count(s.create)} new` : '', s?.update ? `${count(s.update)} updated` : '', s?.newCategories.length ? `new categories: ${s.newCategories.join(', ')}` : ''].filter(Boolean).join(' · ') + '. New medicines show in doctors’ search at once and to patients once a pharmacy stocks them.',
      confirmLabel: 'Import',
      onConfirm: run,
    })

  const shown = useMemo(() => (check?.rows ?? []).filter((r) => (filter === 'all' ? true : filter === 'warning' ? r.warnings.length > 0 && r.action !== 'error' : r.action === filter)), [check, filter])

  return (
    <>
      <PageHeader title="Import medicines" description="Add medicines to the KDC+ catalogue from a spreadsheet: one row per brand and pack. Every row is checked before anything is added." />
      {!allowed ? (
        <Panel>
          <EmptyState title="You can’t import medicines" body="Importing to the catalogue needs the Pharmacy edit permission." />
        </Panel>
      ) : done ? (
        <Panel>
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-vital-50 text-vital-600">
              <PackageCheck className="size-6" />
            </span>
            <div className="text-h4 font-semibold text-ink-900">Catalogue updated</div>
            <p className="max-w-lg text-body-sm text-ink-500">
              {count(done.created)} medicines added, {count(done.updated)} updated, {count(done.unchanged)} left as they were.
              {done.categoriesCreated.length ? ` New categories: ${done.categoriesCreated.join(', ')}.` : ''} Doctors can prescribe them now; patients see them when a partner pharmacy has stock (the pharmacies receive or import it in their portal).
            </p>
            <Button variant="secondary" onClick={() => setDone(null)}>
              <FilePlus2 />
              Import another file
            </Button>
          </div>
        </Panel>
      ) : !check || !read || !file ? (
        <Panel title="Upload the medicines file" description="Use the template (it explains every column), or a product list from other software: common names like Item Name, Composition, Packing, MRP, HSN are recognised.">
          {busy === 'checking' ? <div className="rounded-[14px] bg-ink-50/60 px-6 py-10 text-center text-body-sm text-ink-600">Checking every row against the catalogue…</div> : <FileDrop onFile={(f) => void open(f)} busy={busy === 'reading'} hint="Up to 2,000 rows. Nothing is added until you review and confirm." />}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => downloadBlob('KDC+ medicine catalogue template.xlsx', templateBlob())}>
              <Download />
              Download template
            </Button>
            <span className="text-caption text-ink-400">Required: name, generic name, salts, brand, pack, category, MRP.</span>
          </div>
        </Panel>
      ) : (
        <Panel
          flush
          title={file.name}
          description={`${count(s!.total)} rows${read.sheetName ? ` from “${read.sheetName}”` : ''}. Columns used: ${read.mapped.join(', ')}${read.ignored.length ? `; ignored: ${read.ignored.join(', ')}` : ''}.`}
          actions={
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-body-sm text-ink-700">
                <Switch checked={updateExisting} onCheckedChange={toggleUpdate} disabled={busy !== null} />
                Update existing medicines
              </label>
              <Button variant="secondary" onClick={reset} disabled={busy !== null}>
                <RotateCcw />
                Another file
              </Button>
              <Button onClick={confirmRun} disabled={busy !== null || s!.errors > 0 || !toChange}>
                {busy === 'importing' ? 'Importing…' : busy === 'checking' ? 'Checking…' : `Import ${count(toChange)}`}
              </Button>
            </div>
          }
        >
          {s!.errors ? (
            <div className="mx-4 mt-3 flex gap-2 rounded-tile bg-critical-50 px-3 py-2 text-body-sm text-critical-800">
              <CircleAlert className="mt-0.5 size-4 shrink-0" />
              {count(s!.errors)} row{s!.errors === 1 ? ' has a problem' : 's have problems'}. Nothing is imported until they’re fixed: correct them in the file and upload it again.
            </div>
          ) : !toChange ? (
            <div className="mx-4 mt-3 rounded-tile bg-ink-50 px-3 py-2 text-body-sm text-ink-600">Everything in this file is already in the catalogue.{s!.unchanged && !updateExisting ? ' Turn on “Update existing medicines” to apply the differences shown.' : ''}</div>
          ) : null}
          <div className="px-4 pt-3">
            <CountTabs<Filter>
              label="Rows"
              value={filter}
              onChange={setFilter}
              tabs={[
                { key: 'all', label: 'All', count: s!.total },
                { key: 'create', label: 'New', count: s!.create },
                { key: 'update', label: 'Update', count: s!.update },
                { key: 'unchanged', label: 'No change', count: s!.unchanged },
                { key: 'warning', label: 'Check', count: check.rows.filter((r) => r.warnings.length && r.action !== 'error').length, tone: 'warn' },
                { key: 'error', label: 'Problems', count: s!.errors, tone: 'alert' },
              ]}
            />
          </div>
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full text-body-sm">
              <thead className="text-left text-caption text-ink-400">
                <tr className="border-b border-ink-50">
                  <th className="px-4 py-2 font-medium">Row</th>
                  <th className="px-2 py-2 font-medium">Medicine</th>
                  <th className="px-2 py-2 font-medium">Category</th>
                  <th className="px-2 py-2 text-right font-medium">MRP</th>
                  <th className="px-2 py-2 font-medium">Result</th>
                  <th className="px-4 py-2 font-medium">Check</th>
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, 500).map((c) => {
                  const src = read.rows.find((r) => r.row === c.row)
                  return (
                    <tr key={c.row} className={cn('border-b border-ink-50 align-top', c.action === 'error' && 'bg-critical-50/40')}>
                      <td className="tnum px-4 py-2 text-ink-400">{c.row}</td>
                      <td className="max-w-[280px] px-2 py-2">
                        <div className="font-medium text-ink-800">{String(src?.name ?? '—')}</div>
                        <div className="text-caption text-ink-400">
                          {[src?.pack, src?.generic].filter(Boolean).join(' · ')}
                          {c.existing ? ` · ${c.existing.code}` : ''}
                        </div>
                      </td>
                      <td className="px-2 py-2">
                        {c.category?.name ?? String(src?.category ?? '—')}
                        {c.category?.isNew ? <span className="ml-1 text-caption text-gold-700">(new)</span> : null}
                      </td>
                      <td className="tnum px-2 py-2 text-right">{src?.mrp !== undefined ? `₹${src.mrp}` : '—'}</td>
                      <td className="px-2 py-2">
                        <span className={cn('rounded-chip px-2 py-0.5 text-caption font-semibold', ACTION_TONE[c.action])}>{ACTION_LABEL[c.action]}</span>
                        {c.changes.length ? <div className="mt-1 text-caption text-ink-500">{c.changes.join(', ')}</div> : null}
                      </td>
                      <td className="max-w-[340px] px-4 py-2">
                        <Messages c={c} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {!shown.length ? <EmptyState title="No rows here" /> : shown.length > 500 ? <p className="px-4 py-3 text-caption text-ink-400">Showing the first 500 of {count(shown.length)} rows.</p> : null}
          </div>
        </Panel>
      )}
    </>
  )
}

function Messages({ c }: { c: CatalogueCheckedRow }) {
  const errors = Object.values(c.errors)
  return (
    <div className="space-y-1">
      {errors.length ? (
        <div className="flex gap-1.5 text-critical-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <span>{errors.join(' · ')}</span>
        </div>
      ) : null}
      {c.warnings.length ? (
        <div className="flex gap-1.5 text-gold-700">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <span>{c.warnings.join(' · ')}</span>
        </div>
      ) : null}
      {!errors.length && !c.warnings.length ? (
        <div className="flex items-center gap-1.5 text-vital-700">
          <CircleCheck className="size-4" />
          OK
        </div>
      ) : null}
    </div>
  )
}
