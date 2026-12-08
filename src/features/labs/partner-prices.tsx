'use client'
import { useCallback, useMemo, useRef, useState } from 'react'
import { Copy, Download, Save, Search, Upload } from 'lucide-react'
import { ErrorState, Panel } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { downloadCsv, parseCsv } from '@/lib/csv'
import { count, rupee } from '@/lib/format'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { copyBasePrices, getPrices, importPrices, setPrices, type PriceRow } from '@/services/portal/labs'
import { confirmAction } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import { toast } from 'sonner'

interface Edit { price: string; active: boolean }
interface ImportProblem { line: number; testCode: string; field: string; message: string }

const TRUE = /^(1|true|yes|y|active)$/i
const FALSE = /^(0|false|no|n|inactive)$/i

/** Every test with this lab's price (blank = not offered), editable in place; CSV import and export. */
export function PricesPanel({ lab, onChanged }: { lab: string; onChanged: () => void }) {
  const fetchPrices = useCallback(() => getPrices(lab), [lab])
  const res = useResource(fetchPrices, lab)
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const [q, setQ] = useState('')
  const [onlyPriced, setOnlyPriced] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [problems, setProblems] = useState<ImportProblem[] | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const edit = can('labs.edit')

  const rows = useMemo(() => (res.data ?? []).filter((r) => (!onlyPriced || r.priced) && (!q || `${r.name} ${r.shortName} ${r.testCode}`.toLowerCase().includes(q.toLowerCase()))), [res.data, q, onlyPriced])
  const current = (r: PriceRow): Edit => edits[r.testCode] ?? { price: r.price === null ? '' : String(r.price), active: r.active }
  const dirty = Object.entries(edits).filter(([code, e]) => {
    const r = res.data?.find((x) => x.testCode === code)
    return r && (e.price !== (r.price === null ? '' : String(r.price)) || e.active !== r.active)
  })

  const after = () => {
    setEdits({})
    setErrors({})
    res.reload()
    onChanged()
  }

  async function save() {
    const e: Record<string, string> = {}
    const body: { testCode: string; price: number; active: boolean }[] = []
    for (const [code, x] of dirty) {
      const r = res.data!.find((y) => y.testCode === code)!
      if (!x.price.trim()) {
        if (r.priced) e[code] = 'A priced test can’t be cleared: switch it off instead.'
        continue
      }
      const n = Number(x.price)
      if (!Number.isFinite(n) || n < 1) e[code] = 'Enter a price of ₹1 or more.'
      else if (n > r.mrp) e[code] = `More than the MRP (${rupee(r.mrp)}).`
      else body.push({ testCode: code, price: Math.round(n * 100) / 100, active: x.active })
    }
    setErrors(e)
    if (Object.keys(e).length || !body.length) return
    setBusy(true)
    try {
      await act(() => setPrices(lab, body), `${count(body.length)} price${body.length === 1 ? '' : 's'} saved`)
      after()
    } catch (err) {
      if (err instanceof ApiError) setErrors({ _: err.fields.prices?.[0] ?? errorText(err) })
    } finally {
      setBusy(false)
    }
  }

  const copyBase = () =>
    confirmAction({
      title: 'Copy base prices?',
      description: 'Every active test this lab doesn’t price yet gets the catalogue’s base price. Prices already set stay as they are.',
      confirmLabel: 'Copy base prices',
      onConfirm: async () => {
        await act(() => copyBasePrices(lab), (r) => (r.added ? `${count(r.added)} tests priced at base` : 'Every active test is already priced'))
        after()
      },
    })

  async function importFile(file: File | undefined) {
    if (fileInput.current) fileInput.current.value = ''
    if (!file) return
    const cells = parseCsv(await file.text())
    if (cells.length < 2) return toast.error('The file has no rows. Use the columns testCode, price, active.')
    const head = cells[0].map((h) => h.toLowerCase().replace(/[^a-z]/g, ''))
    const iCode = head.findIndex((h) => h === 'testcode' || h === 'code')
    const iPrice = head.findIndex((h) => h === 'price')
    const iActive = head.findIndex((h) => h === 'active')
    if (iCode < 0 || iPrice < 0) return toast.error('The first row must name the columns: testCode, price (and optionally active).')
    const data = cells.slice(1)
    const rows = data.map((c) => {
      const a = iActive >= 0 ? (c[iActive] ?? '').trim() : ''
      const price = Number((c[iPrice] ?? '').replace(/[₹,\s]/g, ''))
      // A cell that isn't a number is sent as null so the server reports it on its row.
      return { testCode: (c[iCode] ?? '').trim().toUpperCase(), price: Number.isFinite(price) && (c[iPrice] ?? '').trim() ? price : (null as unknown as number), ...(TRUE.test(a) ? { active: true } : FALSE.test(a) ? { active: false } : {}) }
    })
    try {
      await act(() => importPrices(lab, rows), (r) => `${count(r.imported)} prices imported`)
      setProblems(null)
      after()
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).some((k) => k.startsWith('rows.'))) {
        setProblems(
          Object.entries(err.fields)
            .map(([k, v]) => {
              const m = /^rows\.(\d+)(?:\.(\w+))?$/.exec(k)
              const i = m ? Number(m[1]) : -1
              return { line: i + 2, testCode: rows[i]?.testCode ?? '', field: m?.[2] ?? 'row', message: v[0] }
            })
            .sort((a, b) => a.line - b.line),
        )
      }
    }
  }

  const exportCsv = () => {
    const all = res.data ?? []
    downloadCsv(`kdc-lab-${lab}-prices.csv`, ['testCode', 'name', 'mrp', 'basePrice', 'price', 'active'], all.map((r) => [r.testCode, r.name, r.mrp, r.basePrice, r.price ?? '', r.priced ? (r.active ? 'true' : 'false') : '']))
  }

  if (res.error) return <Panel><ErrorState message={res.error} onRetry={res.reload} /></Panel>
  return (
    <Panel
      title="Tests & prices"
      description="What this lab charges for each test. Blank means it doesn’t offer the test; a price can’t exceed the MRP."
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!res.data}><Download />Export CSV</Button>
          {edit ? (
            <>
              <input ref={fileInput} type="file" accept=".csv,text/csv" className="sr-only" id="price-csv" onChange={(e) => void importFile(e.target.files?.[0])} />
              <Button variant="secondary" size="sm" onClick={() => fileInput.current?.click()}><Upload />Import CSV</Button>
              <Button variant="secondary" size="sm" onClick={copyBase}><Copy />Copy base prices</Button>
            </>
          ) : null}
        </div>
      }
      flush
    >
      <div className="flex flex-wrap items-center gap-3 px-5 pb-3">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-300" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search test" aria-label="Search tests" className="pl-9" />
        </div>
        <label className="flex items-center gap-2 text-body-sm text-ink-600"><Switch checked={onlyPriced} onCheckedChange={setOnlyPriced} />Offered only</label>
        {edit && dirty.length ? (
          <div className="ml-auto flex items-center gap-2">
            <span className="tnum text-caption text-ink-500">{dirty.length} unsaved</span>
            <Button variant="ghost" size="sm" onClick={() => { setEdits({}); setErrors({}) }}>Discard</Button>
            <Button size="sm" onClick={save} disabled={busy}><Save />{busy ? 'Saving…' : 'Save prices'}</Button>
          </div>
        ) : null}
      </div>
      {errors._ ? <p role="alert" className="mx-5 mb-2 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">{errors._}</p> : null}
      {!res.data ? (
        <div className="space-y-2 px-5 pb-5">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
      ) : (
        <div className="scrollbar-thin overflow-x-auto pb-2">
          <table className="w-full text-body-sm">
            <thead>
              <tr className="border-y border-ink-50 bg-ink-50/60 text-left text-caption text-ink-500">
                <th className="px-5 py-2 font-medium">Test</th>
                <th className="px-3 py-2 text-right font-medium">MRP</th>
                <th className="px-3 py-2 text-right font-medium">Base</th>
                <th className="px-3 py-2 font-medium">Lab price (₹)</th>
                <th className="px-3 py-2 pr-5 font-medium">Offered</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-50">
              {rows.map((r) => {
                const x = current(r)
                const changed = Boolean(edits[r.testCode])
                return (
                  <tr key={r.testCode} className={cn(changed && 'bg-brand-50/40', r.testStatus !== 'active' && 'text-ink-400')}>
                    <td className="px-5 py-1.5"><div className="font-medium text-ink-800">{r.name}</div><div className="tnum text-caption text-ink-400">{r.testCode}{r.testStatus !== 'active' ? ' · test inactive' : ''}</div></td>
                    <td className="tnum px-3 py-1.5 text-right">{rupee(r.mrp)}</td>
                    <td className="tnum px-3 py-1.5 text-right">{rupee(r.basePrice)}</td>
                    <td className="px-3 py-1.5">
                      <Input type="number" min={1} max={r.mrp} step="any" value={x.price} disabled={!edit} onChange={(e) => setEdits((s) => ({ ...s, [r.testCode]: { ...x, price: e.target.value, ...(x.price === '' && e.target.value !== '' ? { active: true } : {}) } }))} placeholder="Not offered" aria-label={`${r.name} price`} aria-invalid={Boolean(errors[r.testCode])} className="tnum h-8 w-32" />
                      {errors[r.testCode] ? <p className="mt-0.5 text-caption text-critical-700">{errors[r.testCode]}</p> : null}
                    </td>
                    <td className="px-3 py-1.5 pr-5"><Switch checked={x.active && x.price !== ''} disabled={!edit || x.price === ''} onCheckedChange={(v) => setEdits((s) => ({ ...s, [r.testCode]: { ...x, active: v } }))} aria-label={`${r.name} offered`} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!rows.length ? <p className="py-8 text-center text-body-sm text-ink-500">No tests match.</p> : null}
        </div>
      )}

      <Dialog open={Boolean(problems)} onOpenChange={(o) => !o && setProblems(null)}>
        {problems ? (
          <DialogContent title="Nothing was imported" description="The import is all or nothing. Fix these rows in the file and import it again." className="max-w-lg">
            <DialogBody>
              <table className="mb-2 w-full text-body-sm">
                <thead><tr className="text-left text-caption text-ink-400"><th className="py-1 font-medium">Line</th><th className="py-1 font-medium">Test code</th><th className="py-1 font-medium">Problem</th></tr></thead>
                <tbody className="divide-y divide-ink-50">
                  {problems.map((p, i) => <tr key={i}><td className="tnum py-1 pr-2">{p.line}</td><td className="tnum py-1 pr-2">{p.testCode || '—'}</td><td className="py-1 text-critical-700">{p.field !== 'row' ? `${p.field}: ` : ''}{p.message}</td></tr>)}
                </tbody>
              </table>
              <p className="pb-2 text-caption text-ink-400">Line numbers count the header as line 1.</p>
            </DialogBody>
            <DialogFooter><Button onClick={() => setProblems(null)}>OK</Button></DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </Panel>
  )
}
