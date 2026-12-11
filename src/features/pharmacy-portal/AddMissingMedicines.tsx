'use client'
// From a supplier bill's review or a stock import: the medicines it names that aren't in the KDC+ catalogue.
// KDC+ (the KDC+ Store, with pharmacy.edit) adds them to the catalogue at once, through the same
// check-then-import the catalogue spreadsheet uses; a partner pharmacy sends them to KDC+ as
// medicine requests (KDC+ approves them, then the bill or stock file is uploaded again).
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { PackagePlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { errorText } from '@/lib/api/errors'
import { count } from '@/lib/format'
import { cn } from '@/lib/utils'
import { checkCatalogue, importCatalogue, newCategoriesText, type CatalogueRow, type NewCategory } from '@/services/catalogue-import.service'
import type { CatalogueExtras } from '../pharmacy/catalogue-import/sheet'
import { listMyMedicineRequests, medicineCategories, requestMedicine } from '@/services/medicine-requests.service'
import { ApiError } from '@/lib/api/errors'

export interface MissingMedicine {
  name: string
  pack: string
  mrp: number | null
  gstRate: number | null
  /** Whatever the file already says (a catalogue sheet's rows): kept instead of being filled in again. */
  generic?: string
  brand?: string
  category?: string
  rx?: boolean | null
  strength?: string
  hsnCode?: string
}

/** A missing medicine with whatever the uploaded sheet's catalogue columns say about it, so nothing in the file is asked again. */
export function withExtras(base: MissingMedicine, x: CatalogueExtras | undefined): MissingMedicine {
  if (!x) return base
  const text = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())
  const yes = text(x.rxRequired).toLowerCase()
  const schedule = text(x.schedule).toUpperCase()
  const rx = typeof x.rxRequired === 'boolean' ? x.rxRequired : /^(y|yes|true|1|rx)$/.test(yes) ? true : /^(n|no|false|0|otc)$/.test(yes) ? false : ['H', 'H1', 'X'].includes(schedule) ? true : schedule === 'OTC' ? false : null
  return {
    ...base,
    generic: text(x.generic) || text(x.salts) || base.generic,
    brand: text(x.brand) || text(x.manufacturer) || base.brand,
    category: text(x.category) || base.category,
    rx: rx ?? base.rx,
    strength: text(x.strength) || base.strength,
    hsnCode: text(x.hsnCode) || base.hsnCode,
  }
}

interface Draft extends Omit<MissingMedicine, 'rx'> {
  generic: string
  brand: string
  category: string
  rx: '' | 'yes' | 'no'
  mrpText: string
  /** The generic name was guessed from the medicine name (wrong for a brand: "Dolo 650" is Paracetamol 650 mg) and not yet looked at. */
  guessed: boolean
  /** The category the file named, kept for the message when KDC+ has no such category. */
  fileCategory: string
  /** The file's category is new to KDC+: it's sent by name and KDC+ creates it. */
  newCategory: boolean
}

/** Therapy words in a file's category → words of the KDC+ category it belongs under ("Gastrointestinal" → Digestive). */
const THERAPY: [RegExp, string][] = [
  [/gastr|digest|acid|antacid|ulcer|laxat|constipat|diarr|emetic|liver|hepat|\bgi\b|stomach|bowel/i, 'digestive'],
  [/pain|analges|nsaid|fever|antipyret|arthrit|ortho|muscle|joint/i, 'pain'],
  [/cardi|heart|hypertens|\bbp\b|blood pressure|cholest|lipid|statin|anticoag/i, 'cardiac'],
  [/diabet|insulin|glyc|sugar/i, 'diabetes'],
  [/respir|cough|cold|asthma|bronch|lung|antihist|allerg|sinus|nasal|throat/i, 'respiratory'],
  [/vitamin|supplement|mineral|calcium|iron|zinc|multivit|nutri|protein|tonic/i, 'vitamins'],
  [/baby|infant|child|paediat|pediat|mother|matern|pregnan|feeding/i, 'baby'],
  [/skin|derma|hair|cosmet|hygien|oral|dental|personal|soap|lotion/i, 'personal'],
  [/antibiot|anti-?infect|antibacter|antivir|antifung|infection/i, 'antibiotic infect'],
]
/** The existing category nearest a file's category, for a KDC+ server that can't create new ones yet; '' if none is near. */
function nearestCategory(v: string, categories: { slug: string; name: string }[]): string {
  const direct = matchCategory(v, categories)
  if (direct) return direct
  for (const [re, hint] of THERAPY) {
    if (!re.test(v)) continue
    const c = categories.find((c) => hint.split(' ').some((h) => c.name.toLowerCase().includes(h)))
    if (c) return c.slug
  }
  return ''
}

/** "Vitamins" ↔ "Vitamins & Supplements", "digestive" ↔ "Digestive Care": a category the file names, matched loosely. */
const catWords = (v: string) => v.toLowerCase().replace(/&|\band\b|\bcare\b|\bproducts?\b|\bmedicines?\b/g, ' ').split(/[^a-z0-9]+/).filter(Boolean)
function matchCategory(v: string, categories: { slug: string; name: string }[]): string {
  const exact = categories.find((c) => c.slug === v || c.name.toLowerCase() === v.toLowerCase())
  if (exact) return exact.slug
  const want = catWords(v)
  const loose = want.length ? categories.find((c) => { const have = catWords(c.name); return want.every((w) => have.includes(w)) || have.every((w) => want.includes(w)) }) : undefined
  return loose?.slug ?? ''
}

/** "Paracetamol 500mg" → "Paracetamol 500 mg"; the salt is the words before the strength. */
const spaced = (s: string) => s.replace(/(\d)\s*(mg|mcg|g|ml|iu)\b/gi, (_, d: string, u: string) => `${d} ${u.toLowerCase()}`).trim()
const saltOf = (generic: string) => generic.replace(/\b\d+(\.\d+)?\s*(mg|mcg|g|ml|iu|%)?\b.*$/i, '').trim() || generic.trim()
const strengthOf = (s: string) => /(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu)\b/i.exec(s)
/** Where the medicines came from: the wording, and the note on a request KDC+ reviews. */
const SOURCE = {
  bill: { doc: 'bill', matched: 'the bill’s lines are matched', note: 'From a supplier bill (Receipts → Upload supplier bill).' },
  stock: { doc: 'stock file', matched: 'the file’s rows are checked again', note: 'From a stock file (Inventory → Import stock).' },
  sheet: { doc: 'sheet', matched: 'the sheet is checked again', note: 'From a catalogue sheet (Pharmacy → Import medicines).' },
} as const
const FORM = /\b(tablet|capsule|syrup|suspension|injection|ointment|cream|gel|drops|inhaler|powder|sachet|solution|spray)s?\b/i

export function AddMissingMedicines({ medicines, mode, source, open, onClose, onAdded }: { medicines: MissingMedicine[]; mode: 'catalogue' | 'request'; source: keyof typeof SOURCE; open: boolean; onClose: () => void; onAdded: () => void | Promise<void> }) {
  const src = SOURCE[source]
  const [rows, setRows] = useState<Draft[]>([])
  const [categories, setCategories] = useState<{ slug: string; name: string }[]>([])
  const [errors, setErrors] = useState<Record<number, Record<string, string>>>({})
  const [busy, setBusy] = useState(false)
  /** The pharmacy's pending requests (name|pack → code): those aren't asked for again. */
  const [pending, setPending] = useState<Map<string, string> | null>(null)
  const [already, setAlready] = useState<{ name: string; code: string }[]>([])
  /** Medicines the file gave no MRP for: left out (it can't be guessed), named in a note. */
  const [noMrp, setNoMrp] = useState<string[]>([])
  const reqKey = (name: string, pack: string) => `${name.trim().toLowerCase()}|${pack.trim().toLowerCase()}`

  useEffect(() => {
    if (!open || mode !== 'request') return
    let alive = true
    ;(async () => {
      const out = new Map<string, string>()
      for (let page = 1; page <= 20; page++) {
        const r = await listMyMedicineRequests({ status: 'pending', page, limit: 100 })
        r.rows.forEach((x) => out.set(reqKey(x.name, x.pack), x.code))
        if (page * 100 >= r.total || !r.rows.length) break
      }
      if (alive) setPending(out)
    })().catch(() => alive && setPending(new Map()))
    return () => {
      alive = false
    }
  }, [open, mode])

  useEffect(() => {
    if (!open) return
    let alive = true
    medicineCategories()
      .then((c) => alive && setCategories(c))
      .catch((e: unknown) => toast.error(errorText(e)))
    return () => {
      alive = false
    }
  }, [open])

  const onOpenChange = (o: boolean) => {
    if (!o && !busy) onClose()
  }
  // Fresh rows each time it opens (from the bill or file), not kept from a previous one.
  const [openedFor, setOpenedFor] = useState<MissingMedicine[] | null>(null)
  if (open && openedFor !== medicines) {
    setOpenedFor(medicines)
    // What the file left out is filled in the way the KDC+ server does it (nothing to type); only a missing MRP can't be.
    const priced = medicines.filter((m) => (m.mrp ?? 0) >= 1)
    setNoMrp(medicines.filter((m) => !((m.mrp ?? 0) >= 1)).map((m) => m.name))
    setRows(priced.map((m) => ({
      ...m,
      generic: m.generic?.trim() || spaced(m.name.replace(FORM, '')),
      guessed: !m.generic?.trim(),
      pack: m.pack?.trim() || 'Pack of 1',
      brand: m.brand?.trim() || /^[A-Za-z][A-Za-z.&'-]*/.exec(m.name.trim())?.[0] || m.name.trim(),
      category: m.category?.trim() || 'General',
      fileCategory: m.category?.trim() ?? '',
      newCategory: false,
      rx: m.rx === false ? 'no' : 'yes',
      mrpText: String(m.mrp),
    })))
    setErrors({})
    setAlready([])
  }
  // Already requested and waiting for KDC+: shown as such, not sent again.
  if (pending?.size && rows.some((r) => pending.has(reqKey(r.name, r.pack)))) {
    setAlready((a) => [...a, ...rows.filter((r) => pending.has(reqKey(r.name, r.pack))).map((r) => ({ name: r.name, code: pending.get(reqKey(r.name, r.pack))! }))])
    setRows(rows.filter((r) => !pending.has(reqKey(r.name, r.pack))))
  }

  if (categories.length && rows.some((r) => r.category && !r.newCategory && !categories.some((c) => c.slug === r.category))) {
    // A category KDC+ has (loosely matched) is used; one it doesn't have is kept by name and created with the medicine.
    setRows(rows.map((r) => {
      if (!r.category || r.newCategory || categories.some((c) => c.slug === r.category)) return r
      const slug = matchCategory(r.category, categories)
      return slug ? { ...r, category: slug } : { ...r, newCategory: true }
    }))
  }

  const set = (i: number, patch: Partial<Draft>) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)))
  const setAll = (patch: Partial<Draft>) => setRows((rs) => rs.map((r) => ({ ...r, ...patch })))

  function validate(): boolean {
    const out: Record<number, Record<string, string>> = {}
    rows.forEach((r, i) => {
      const e: Record<string, string> = {}
      if (r.name.trim().length < 2) e.name = 'Name'
      if (r.pack.trim().length < 2) e.pack = 'Pack, e.g. Strip of 10 tablets'
      if (r.generic.trim().length < 2) e.generic = 'Generic name'
      if (r.brand.trim().length < 2) e.brand = 'Brand or company'
      if (!r.category) e.category = r.fileCategory ? `Category: KDC+ has no “${r.fileCategory}” yet, choose the closest` : 'Category'
      if (!r.rx) e.rx = 'Prescription?'
      const mrp = Number(r.mrpText)
      if (!(mrp >= 1)) e.mrp = 'MRP'
      if (Object.keys(e).length) out[i] = e
    })
    setErrors(out)
    return !Object.keys(out).length
  }

  async function submit() {
    if (!validate()) return void toast.error('Fill in the highlighted fields.')
    setBusy(true)
    try {
      if (mode === 'catalogue') {
        const sheet: CatalogueRow[] = rows.map((r, i) => {
          const st = strengthOf(r.generic) ?? strengthOf(r.name)
          const form = FORM.exec(`${r.name} ${r.pack}`)?.[1]
          return { row: i + 2, name: r.name.trim(), generic: r.generic.trim(), salts: saltOf(r.generic), brand: r.brand.trim(), pack: r.pack.trim(), strength: r.strength || (st ? `${st[1]} ${st[2].toLowerCase()}` : undefined), hsnCode: r.hsnCode || undefined, dosageForm: form ? form.toLowerCase() : undefined, category: r.category, mrp: Number(r.mrpText), gstRate: r.gstRate ?? undefined, rxRequired: r.rx === 'yes' ? 'Yes' : 'No' }
        })
        const check = await checkCatalogue(sheet, false)
        const bad = check.rows.filter((r) => r.action === 'error')
        if (bad.length) {
          setErrors(Object.fromEntries(bad.map((b) => [b.row - 2, b.errors])))
          return void toast.error(`${count(bad.length)} medicine${bad.length === 1 ? ' has' : 's have'} a problem: ${Object.values(bad[0].errors)[0] ?? 'check it'}`)
        }
        const done = await importCatalogue(sheet, false)
        toast.success(`${count(done.created)} medicine${done.created === 1 ? '' : 's'} added to the KDC+ catalogue${done.newCategories?.length ? `. New categories: ${newCategoriesText(done.newCategories)}` : ''}`, { duration: 8000 })
      } else {
        let sent = 0
        let dup = 0
        const made: NewCategory[] = []
        const parked: string[] = []
        for (const r of rows) {
          const st = strengthOf(r.generic) ?? strengthOf(r.name)
          const mrp = Number(r.mrpText)
          const ask = (category: string, note: string) => requestMedicine({ name: r.name.trim(), generic: r.generic.trim(), salts: [saltOf(r.generic)], brand: r.brand.trim(), pack: r.pack.trim(), strength: st ? `${st[1]} ${st[2].toLowerCase()}` : null, mrp, price: mrp, gstRate: r.gstRate ?? undefined, category, rxRequired: r.rx === 'yes', note })
          try {
            let req
            try {
              req = await ask(r.category, src.note)
            } catch (e) {
              // A KDC+ server that can't create categories yet: send it under the nearest one (or the first), and tell KDC+
              // the file's own category in the note; it's reviewed before patients see it, so it can be set right then.
              if (!(e instanceof ApiError && e.status === 422 && e.fields.category && r.newCategory && categories.length)) throw e
              const near = nearestCategory(r.fileCategory, categories) || categories[0].slug
              const wanted = r.fileCategory || 'none given'
              req = await ask(near, `${src.note} Category in the pharmacy’s file: “${wanted}” (not in KDC+ yet; sent under ${categories.find((c) => c.slug === near)?.name}).`)
              parked.push(`${wanted} → ${categories.find((c) => c.slug === near)?.name}`)
            }
            sent++
            if (req.newCategory && !made.some((c) => c.id === req.newCategory!.id)) made.push(req.newCategory)
          } catch (e) {
            // Asked for already (or added meanwhile): nothing to do for this one, carry on with the rest.
            if (e instanceof ApiError && e.status === 409) dup++
            else throw e
          }
        }
        toast.success(`${sent ? `${count(sent)} request${sent === 1 ? '' : 's'} sent to KDC+.` : 'Nothing new to send.'}${dup ? ` ${count(dup)} ${dup === 1 ? 'was' : 'were'} already requested or in the catalogue.` : ''} ${made.length ? ` New ${made.length === 1 ? 'category' : 'categories'} created: ${newCategoriesText(made)}.` : ''}${parked.length ? ` Not in KDC+ yet, sent under the nearest category for KDC+ to set when approving: ${[...new Set(parked)].join(', ')}.` : ''} Once approved, upload the ${src.doc} again.`, { duration: 10000 })
      }
      await onAdded()
      onClose()
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const newNames = [...new Set(rows.filter((r) => r.newCategory && !categories.some((c) => c.slug === r.category)).map((r) => r.category))]
  const catOptions = [...categories.map((c) => ({ value: c.slug, label: c.name })), ...newNames.map((n) => ({ value: n, label: `${n} (new, from your file)` }))]
  const rxOptions = [{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes (Rx)' }]
  const cell = (i: number, k: string) => errors[i]?.[k]
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={mode === 'catalogue' ? 'Add these medicines to the KDC+ catalogue' : 'Ask KDC+ to add these medicines'}
        description={mode === 'catalogue' ? `Filled in from the ${src.doc}. Check the generic name, brand, category and whether a prescription is needed; they are then added and ${src.matched}.` : `Filled in from the ${src.doc}. KDC+ checks each one and adds it to the catalogue; then upload the ${src.doc} again.`}
        className="max-w-6xl"
      >
        <DialogBody className="space-y-3">
          {noMrp.length ? (
            <p role="status" className="rounded-tile bg-caution-50 px-3 py-2 text-caption text-caution-800">
              Left out, no MRP in the {src.doc}: {noMrp.join(', ')}. Add the MRP to the file and upload it again.
            </p>
          ) : null}
          {already.length ? (
            <p role="status" className="rounded-tile bg-brand-50 px-3 py-2 text-caption text-brand-800">
              {count(already.length)} already requested, KDC+ is reviewing {already.length === 1 ? 'it' : 'them'}: {already.map((x) => `${x.name} (${x.code})`).join(', ')}.
              {rows.length ? ' Only the others are sent.' : ' Nothing else to send.'}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3 rounded-tile bg-ink-50/70 px-3 py-2 text-caption text-ink-600">
            <span className="font-medium">For all:</span>
            <span className="w-56"><Select value="" onValueChange={(v) => setAll({ category: v })} options={catOptions} placeholder="Category" ariaLabel="Category for all" /></span>
            <span className="w-40"><Select value="" onValueChange={(v) => setAll({ rx: v as Draft['rx'] })} options={rxOptions} placeholder="Prescription" ariaLabel="Prescription for all" /></span>
            <span className="w-48"><Input placeholder="Brand for all" aria-label="Brand for all" onBlur={(e) => e.target.value.trim() && setAll({ brand: e.target.value.trim() })} /></span>
          </div>
          <div className="scrollbar-thin max-h-[55vh] overflow-auto rounded-tile ring-1 ring-ink-100">
            <table className="w-full min-w-[1100px] text-caption">
              <thead className="sticky top-0 z-10 bg-ink-50 text-left text-ink-500">
                <tr>{['Medicine name', 'Pack', 'Generic name (salt + strength)', 'Brand / company', 'Category', 'Prescription', 'MRP ₹', 'GST'].map((h) => <th key={h} scope="col" className="px-2 py-2 font-medium whitespace-nowrap">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-ink-50">
                {rows.map((r, i) => (
                  <tr key={`${r.name}|${i}`} className="align-top">
                    <td className="px-2 py-1.5"><Input value={r.name} onChange={(e) => set(i, { name: e.target.value })} aria-label={`Name, row ${i + 1}`} aria-invalid={Boolean(cell(i, 'name'))} /></td>
                    <td className="px-2 py-1.5"><Input value={r.pack} onChange={(e) => set(i, { pack: e.target.value })} aria-label={`Pack, row ${i + 1}`} aria-invalid={Boolean(cell(i, 'pack'))} /></td>
                    <td className="px-2 py-1.5"><Input value={r.generic} onChange={(e) => set(i, { generic: e.target.value, guessed: false })} onFocus={() => r.guessed && set(i, { guessed: false })} aria-label={`Generic name, row ${i + 1}`} aria-invalid={Boolean(cell(i, 'generic'))} aria-describedby={r.guessed ? 'missing-guessed-note' : undefined} className={cn(r.guessed && 'bg-gold-50 ring-gold-300')} title={r.guessed ? 'Guessed from the medicine name: check it' : undefined} /></td>
                    <td className="px-2 py-1.5"><Input value={r.brand} onChange={(e) => set(i, { brand: e.target.value })} aria-label={`Brand, row ${i + 1}`} aria-invalid={Boolean(cell(i, 'brand'))} placeholder="e.g. Micro Labs" /></td>
                    <td className="w-48 px-2 py-1.5"><Select value={r.category} onValueChange={(v) => set(i, { category: v })} options={catOptions} placeholder="Choose" ariaLabel={`Category, row ${i + 1}`} invalid={Boolean(cell(i, 'category'))} /></td>
                    <td className="w-32 px-2 py-1.5"><Select value={r.rx} onValueChange={(v) => set(i, { rx: v as Draft['rx'] })} options={rxOptions} placeholder="Choose" ariaLabel={`Prescription, row ${i + 1}`} invalid={Boolean(cell(i, 'rx'))} /></td>
                    <td className="w-24 px-2 py-1.5"><Input value={r.mrpText} onChange={(e) => set(i, { mrpText: e.target.value })} inputMode="decimal" className="tnum" aria-label={`MRP, row ${i + 1}`} aria-invalid={Boolean(cell(i, 'mrp'))} /></td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-ink-500">{r.gstRate === null ? 'Catalogue' : `${r.gstRate}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {Object.keys(errors).length ? (
            <ul className={cn('space-y-0.5 text-caption text-critical-700')} role="alert">
              {Object.entries(errors).slice(0, 5).map(([i, e]) => <li key={i}>{rows[Number(i)]?.name.trim() || `Row ${Number(i) + 1}`}: {Object.values(e).join(', ')}</li>)}
            </ul>
          ) : null}
          {rows.some((r) => r.guessed) ? (
            <p id="missing-guessed-note" className="rounded-tile bg-gold-50 px-3 py-2 text-caption text-gold-800">
              Generic names in yellow aren’t in the file, so they’re taken from the medicine name; KDC+ checks them when reviewing. Add a Generic name column to the file to give the real composition (it drives substitutes and the allergy check).
            </p>
          ) : null}
          <p className="text-micro text-ink-400">Medicines under Schedule H, H1 or X always need a prescription. MRP and GST come from the {src.doc}; the selling price starts at the MRP.</p>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={busy || !rows.length}><PackagePlus />{busy ? 'Saving…' : mode === 'catalogue' ? `Add ${count(rows.length)} medicine${rows.length === 1 ? '' : 's'}` : rows.length ? `Send ${count(rows.length)} request${rows.length === 1 ? '' : 's'}` : 'Nothing new to send'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
