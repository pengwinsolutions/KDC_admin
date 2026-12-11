'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, ArrowLeft, Ban, CheckCircle2, Download, FileSpreadsheet, FileText, Paperclip, Plus, Save, Search, Sparkles, Trash2, Upload, X } from 'lucide-react'
import { ErrorState, KV, PageHeader, Panel, StatusBadge } from '@/components/data/primitives'
import { NoAccess } from '@/components/layout/no-access'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { saveBlob } from '@/lib/api/http'
import { GSTIN_INVALID, GSTIN_STRICT } from '@/lib/india'
import { count, date, dateTime, rupee } from '@/lib/format'
import { cn } from '@/lib/utils'
import { autoAddMedicines, namedDetails, newCategoriesText, type AutoAddResult, type CatalogueRow } from '@/services/catalogue-import.service'
import { fileContent, lineAmounts, uploadSupplierInvoice, type CatalogueMatch, type MatchedMedicine, type Receipt, type ReceiptInput } from '@/services/portal/inventory'
import { downloadBlob } from '@/lib/xlsx'
import { confirmAction } from '@/store/overlay.store'
import { GST_RATES } from '@/types'
import { MedicinePicker } from './MedicinePicker'
import { askForMedicine } from './MedicineRequestsScreen'
import { AddMissingMedicines, withExtras, type MissingMedicine } from './AddMissingMedicines'
import { can } from '@/store/session.store'
import { templateBlob as catalogueTemplate, type TemplateRow } from '../pharmacy/catalogue-import/sheet'
import { FileDrop } from './stock-import/FileDrop'
import { BillError, billTemplate, HEADER_LABEL, readBill, type Bill, type BillHeader, type BillLine } from './receipt-sheet'
import { LinkedPoPanel, useLinkedPo, type LinkedPo } from '../kdc-store/linked-po'
import { SupplierPicker, type SupplierRef } from '../kdc-store/SupplierPicker'
import { RECEIPT_TONE } from './ReceiptsScreen'
import { useStoreCaps, useStoreScope } from './store-scope'

/* ---------------------------------------------------------------- model */

interface DraftLine {
  key: string
  medicineCode: string
  medicineName: string
  pack: string
  /** The catalogue selling price, when known: MRP may not be below it. */
  price: number | null
  batchNo: string
  mfgDate: string
  expiryDate: string
  qty: string
  freeQty: string
  purchaseRate: string
  discountPct: string
  gstRate: string
  mrp: string
  rackLocation: string
  /** KDC+ Store: the purchase-order line this receives against (receipts made from a PO). */
  poLineId: string | null
  /** The saved line's id (drafts being edited). */
  id: string | null
  /** A saved rate and discount the server hides from this person (no inventory.costs): kept as saved unless retyped. */
  rateHidden: boolean
}

interface Header {
  supplierName: string
  supplierGstin: string
  supplierInvoiceNo: string
  supplierInvoiceDate: string
}

let seq = 0
const newKey = () => `l${++seq}`
const blankLine = (): DraftLine => ({ key: newKey(), medicineCode: '', medicineName: '', pack: '', price: null, batchNo: '', mfgDate: '', expiryDate: '', qty: '', freeQty: '', purchaseRate: '', discountPct: '', gstRate: '', mrp: '', rackLocation: '', poLineId: null, id: null, rateHidden: false })
const isBlank = (l: DraftLine) => !l.medicineCode && !l.batchNo.trim() && !l.qty && !l.purchaseRate && !l.mrp
const numOr = (v: string, d = 0) => (v.trim() === '' ? d : Number(v))
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

const fromReceipt = (r: Receipt): DraftLine[] =>
  r.lines.map((l) => ({ key: newKey(), medicineCode: l.medicineCode, medicineName: l.medicineName, pack: l.pack, price: null, batchNo: l.batchNo, mfgDate: l.mfgDate ?? '', expiryDate: l.expiryDate ?? '', qty: String(l.qty), freeQty: l.freeQty ? String(l.freeQty) : '', purchaseRate: l.purchaseRate === null ? '' : String(l.purchaseRate), discountPct: l.discountPct ? String(l.discountPct) : '', gstRate: String(l.gstRate), mrp: String(l.mrp), rackLocation: l.rackLocation ?? '', poLineId: l.poLineId ?? null, id: l.id ?? null, rateHidden: l.purchaseRate === null && Boolean(l.id) }))

/** Checks what the browser can; the server is the authority (and checks MRP against the catalogue, existing batches…). */
function validate(h: Header, lines: DraftLine[], po?: LinkedPo | null): Record<string, string> {
  const e: Record<string, string> = {}
  if (!h.supplierName.trim()) e.supplierName = 'Supplier name is required.'
  if (h.supplierGstin.trim() && !GSTIN_STRICT.test(h.supplierGstin.trim().toUpperCase())) e.supplierGstin = GSTIN_INVALID
  if (!h.supplierInvoiceNo.trim()) e.supplierInvoiceNo = 'Invoice number is required.'
  if (!h.supplierInvoiceDate) e.supplierInvoiceDate = 'Invoice date is required.'
  else if (h.supplierInvoiceDate > today()) e.supplierInvoiceDate = 'Invoice date can’t be in the future.'
  if (!lines.length) e.lines = 'Add at least one line.'
  lines.forEach((l, i) => {
    const k = (f: string) => `lines.${i}.${f}`
    if (!l.medicineCode) e[k('medicineCode')] = 'Choose the medicine.'
    if (!l.batchNo.trim()) e[k('batchNo')] = 'Required.'
    if (!l.expiryDate) e[k('expiryDate')] = 'Required.'
    else if (l.expiryDate <= today()) e[k('expiryDate')] = 'Must be after today.'
    else if (l.mfgDate && l.expiryDate <= l.mfgDate) e[k('expiryDate')] = 'Must be after the mfg. date.'
    const qty = Number(l.qty)
    if (!l.qty || !Number.isInteger(qty) || qty < 1) e[k('qty')] = 'Whole packs, at least 1.'
    else if (po && l.poLineId) {
      // Free packs don't count towards what was ordered; the same PO line may be split over batches.
      const left = po.outstanding.get(l.poLineId)
      const onLine = lines.filter((x) => x.poLineId === l.poLineId).reduce((t, x) => t + (Number(x.qty) || 0), 0)
      if (left !== undefined && onLine > left) e[k('qty')] = `Only ${left} outstanding on the PO${onLine !== qty ? ' (over all batches of this line)' : ''}.`
    }
    if (l.freeQty && (!Number.isInteger(Number(l.freeQty)) || Number(l.freeQty) < 0)) e[k('freeQty')] = 'Whole packs.'
    const mrp = Number(l.mrp)
    if (!l.mrp || !(mrp > 0)) e[k('mrp')] = 'Required.'
    else if (l.price !== null && mrp < l.price) e[k('mrp')] = `At least the selling price ${rupee(l.price)}.`
    const rate = Number(l.purchaseRate)
    if (l.rateHidden && l.purchaseRate === '') {
      // Kept as saved; the server checks it against the MRP.
    } else if (l.purchaseRate === '' || !(rate >= 0)) e[k('purchaseRate')] = 'Required.'
    else if (mrp > 0 && rate > mrp) e[k('purchaseRate')] = 'Can’t exceed MRP.'
    if (l.discountPct && !(Number(l.discountPct) >= 0 && Number(l.discountPct) <= 100)) e[k('discountPct')] = '0–100.'
    if (l.gstRate === '') e[k('gstRate')] = 'Required.'
  })
  return e
}

const toInput = (h: Header, lines: DraftLine[], attachmentFileId: string | null, supplierCode?: string | null): ReceiptInput => ({
  supplierName: h.supplierName,
  supplierCode,
  supplierGstin: h.supplierGstin,
  supplierInvoiceNo: h.supplierInvoiceNo,
  supplierInvoiceDate: h.supplierInvoiceDate,
  attachmentFileId,
  lines: lines.map((l) => ({ medicineCode: l.medicineCode, batchNo: l.batchNo, mfgDate: l.mfgDate || null, expiryDate: l.expiryDate || null, qty: numOr(l.qty), freeQty: numOr(l.freeQty), ...(l.rateHidden && l.purchaseRate === '' ? { purchaseRate: null, discountPct: null } : { purchaseRate: numOr(l.purchaseRate), discountPct: numOr(l.discountPct) }), gstRate: numOr(l.gstRate), mrp: numOr(l.mrp), rackLocation: l.rackLocation || null, poLineId: l.poLineId, id: l.id })),
})

/** Server field errors: the first message per key (`supplierName`, `lines.3.expiryDate`…). */
const fieldErrors = (e: unknown) => (e instanceof ApiError ? Object.fromEntries(Object.entries(e.fields).filter(([, v]) => v?.[0]).map(([k, v]) => [k, v[0]])) : {})

/* ---------------------------------------------------------------- screen */

export function PharmacyReceiptScreen({ code }: { code?: string }) {
  const { inv, href } = useStoreScope()
  const caps = useStoreCaps()
  const fetchReceipt = useCallback(() => (code ? inv.getReceipt(code) : Promise.resolve(null)), [inv, code])
  const res = useResource(fetchReceipt, code ?? 'new')
  const [updated, setUpdated] = useState<Receipt | null>(null)
  const receipt = updated && updated.code === code ? updated : res.data

  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (code && !receipt) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }
  // Read-only (admin pharmacy.view): drafts are shown, not edited.
  if (receipt && (receipt.status !== 'draft' || !caps.receive)) return <ReceiptView receipt={receipt} />
  if (!caps.receive) return <NoAccess what="receiving stock" home={href('/receipts')} homeLabel="Back to receipts" hint="You can view receipts. Ask the store’s owner if you need to receive stock." />
  return <ReceiptEditor key={receipt?.code ?? 'new'} receipt={receipt ?? null} onChanged={setUpdated} />
}

function BackLink() {
  const { href } = useStoreScope()
  return (
    <Link href={href('/receipts')} className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline">
      <ArrowLeft className="size-3.5" />
      All receipts
    </Link>
  )
}

function Totals({ taxable, gst, total, className }: { taxable: number; gst: number; total: number; className?: string }) {
  return (
    <dl className={cn('tnum grid grid-cols-3 gap-3 text-body-sm sm:flex sm:justify-end sm:gap-8', className)} aria-label="Totals">
      <div><dt className="text-caption text-ink-400">Taxable value</dt><dd className="font-medium text-ink-800">{rupee2(taxable)}</dd></div>
      <div><dt className="text-caption text-ink-400">GST</dt><dd className="font-medium text-ink-800">{rupee2(gst)}</dd></div>
      <div><dt className="text-caption text-ink-400">Total</dt><dd className="font-display text-title-sm text-ink-900">{rupee2(total)}</dd></div>
    </dl>
  )
}
const inr2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const rupee2 = (n: number) => `₹${inr2.format(n)}`

/** `receiptCode`: the file is the saved receipt's attachment, so it is read through the receipt (any staff who can view it), not /files (uploader only). */
function Attachment({ id, name, receiptCode }: { id: string; name: string | null; receiptCode?: string | null }) {
  const { inv } = useStoreScope()
  const [busy, setBusy] = useState(false)
  const open = async () => {
    setBusy(true)
    try {
      const f = receiptCode ? await inv.receiptAttachment(receiptCode) : await fileContent(id)
      saveBlob(f.blob, f.name ?? name ?? `supplier-invoice-${id}`)
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button variant="ghost" size="sm" onClick={open} disabled={busy}>
      <Download />
      {busy ? 'Downloading…' : (name ?? 'Supplier invoice')}
    </Button>
  )
}

/* ---------------------------------------------------------------- posted / cancelled */

/** Purchase-cost columns, left out for people the server hides costs from (no inventory.costs). */
const COST_COLUMNS = new Set(['Rate', 'Disc.', 'Amount'])

function ReceiptView({ receipt: r }: { receipt: Receipt }) {
  const costs = r.lines.every((l) => l.purchaseRate !== null)
  const po = useLinkedPo(r.purchaseOrderCode)
  const { href } = useStoreScope()
  const { poView } = useStoreCaps()
  return (
    <>
      <BackLink />
      <PageHeader title={r.code} description={`${r.supplierName} · invoice ${r.supplierInvoiceNo || '—'}, ${date(r.supplierInvoiceDate)}`} actions={<StatusBadge label={r.status === 'posted' ? 'Posted' : r.status === 'draft' ? 'Draft' : 'Cancelled'} tone={RECEIPT_TONE[r.status]} />} />
      {r.purchaseOrderCode ? <LinkedPoPanel code={r.purchaseOrderCode} po={po} lines={r.lines} className="mb-4" /> : null}
      <Panel title="Receipt">
        <KV
          items={[
            ['Supplier', poView && r.supplierCode ? <Link key="s" href={href(`/suppliers/${encodeURIComponent(r.supplierCode)}`)} className="text-brand-700 hover:underline">{r.supplierName} <span className="tnum text-caption text-ink-400">{r.supplierCode}</span></Link> : r.supplierName],
            ['Supplier GSTIN', r.supplierGstin ?? '—'],
            ['Invoice', `${r.supplierInvoiceNo}, ${date(r.supplierInvoiceDate)}`],
            ['Invoice file', r.attachmentFileId ? <Attachment key="a" id={r.attachmentFileId} name={r.attachmentName} receiptCode={r.code} /> : '—'],
            ['Created', [dateTime(r.createdAt), r.createdBy].filter((x) => x && x !== '—').join(' · ') || '—'],
            ...(r.status === 'posted' ? ([['Posted', [dateTime(r.postedAt), r.postedBy].filter((x) => x && x !== '—').join(' · ') || '—']] as [string, string][]) : []),
          ]}
        />
      </Panel>
      <Panel title={`Lines (${count(r.lines.length)})`} className="mt-4" flush>
        <div className="scrollbar-thin relative overflow-x-auto">
          <table className="w-full text-body-sm">
            <caption className="sr-only">Receipt lines</caption>
            <thead>
              <tr className="border-b border-ink-50 text-left text-caption text-ink-400">
                {['Medicine', 'Batch', 'Mfg', 'Expiry', 'Qty', 'Free', 'Rate', 'Disc.', 'GST', 'MRP', 'Rack', 'Amount'].map((h, i) => (!costs && COST_COLUMNS.has(h) ? null : <th key={h} scope="col" className={cn('px-3 py-2 font-medium whitespace-nowrap first:pl-4 last:pr-4', i >= 4 && i !== 10 && 'text-right')}>{h}</th>))}
              </tr>
            </thead>
            <tbody className="tnum divide-y divide-ink-50">
              {r.lines.map((l, i) => {
                const a = lineAmounts(l)
                return (
                  <tr key={i}>
                    <td className="px-3 py-2 pl-4"><div className="font-medium text-ink-800">{l.medicineName || l.medicineCode}</div><div className="text-micro text-ink-400">{[l.pack, l.medicineCode].filter(Boolean).join(' · ')}</div></td>
                    <td className="px-3 py-2">{l.batchNo}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{date(l.mfgDate)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{date(l.expiryDate)}</td>
                    <td className="px-3 py-2 text-right">{l.qty}</td>
                    <td className="px-3 py-2 text-right">{l.freeQty || '—'}</td>
                    {costs ? <td className="px-3 py-2 text-right">{rupee2(l.purchaseRate ?? 0)}</td> : null}
                    {costs ? <td className="px-3 py-2 text-right">{l.discountPct ? `${l.discountPct}%` : '—'}</td> : null}
                    <td className="px-3 py-2 text-right">{l.gstRate}%</td>
                    <td className="px-3 py-2 text-right">{rupee2(l.mrp)}</td>
                    <td className="px-3 py-2">{l.rackLocation ?? '—'}</td>
                    {costs ? <td className="px-3 py-2 pr-4 text-right font-medium">{rupee2(a.total)}</td> : null}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {r.totals ? (
          <div className="border-t border-ink-50 px-4 py-3">
            <Totals {...r.totals} />
          </div>
        ) : null}
      </Panel>
    </>
  )
}

/* ---------------------------------------------------------------- draft editor */

function ReceiptEditor({ receipt, onChanged }: { receipt: Receipt | null; onChanged: (r: Receipt) => void }) {
  const router = useRouter()
  const { inv, href, kind } = useStoreScope()
  const { poView } = useStoreCaps()
  const { cancelReceipt, createReceipt, matchCatalogue, postReceipt, updateReceipt } = inv
  const poCode = receipt?.purchaseOrderCode ?? null
  // Manual receipts: optionally linked to one of the store's suppliers (a PO receipt keeps its PO's supplier); partners since Wave 4.
  const pickSupplier = poView && !poCode
  const [supplier, setSupplier] = useState<SupplierRef | null>(() => (receipt?.supplierCode ? { code: receipt.supplierCode, name: receipt.supplierName, gstin: receipt.supplierGstin } : null))
  const po = useLinkedPo(poCode)
  const linked = po.data
  const [header, setHeader] = useState<Header>(() => ({ supplierName: receipt?.supplierName ?? '', supplierGstin: receipt?.supplierGstin ?? '', supplierInvoiceNo: receipt?.supplierInvoiceNo ?? '', supplierInvoiceDate: receipt?.supplierInvoiceDate ?? '' }))
  const [lines, setLines] = useState<DraftLine[]>(() => (receipt?.lines.length ? fromReceipt(receipt) : [blankLine()]))
  const [attachment, setAttachment] = useState<{ id: string; name: string | null } | null>(() => (receipt?.attachmentFileId ? { id: receipt.attachmentFileId, name: receipt.attachmentName } : null))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [general, setGeneral] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState<null | 'save' | 'post' | 'cancel' | 'upload' | 'import' | 'read'>(null)
  const [bill, setBill] = useState<ReviewedBill | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const csvRef = useRef<HTMLInputElement>(null)
  const code = receipt?.code ?? null

  // Leaving with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const touch = () => {
    setDirty(true)
    setGeneral(null)
  }
  const setH = (k: keyof Header, v: string) => {
    setHeader((h) => ({ ...h, [k]: v }))
    setErrors((e) => ({ ...e, [k]: '' }))
    touch()
  }
  const setL = (i: number, patch: Partial<DraftLine>) => {
    setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)))
    setErrors((e) => {
      const next = { ...e }
      for (const f of Object.keys(patch)) delete next[`lines.${i}.${f}`]
      delete next[`lines.${i}`]
      return next
    })
    touch()
  }
  const removeLine = (i: number) => {
    setLines((ls) => (ls.length > 1 ? ls.filter((_, k) => k !== i) : [blankLine()]))
    // Line errors are positional: they no longer match after a removal.
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith('lines.'))))
    touch()
  }

  const anyHidden = lines.some((l) => l.rateHidden && l.purchaseRate === '')
  const totals = lines.reduce(
    (t, l) => {
      const a = lineAmounts({ qty: numOr(l.qty), purchaseRate: numOr(l.purchaseRate), discountPct: numOr(l.discountPct), gstRate: numOr(l.gstRate) })
      return { taxable: t.taxable + a.taxable, gst: t.gst + a.gst, total: t.total + a.total }
    },
    { taxable: 0, gst: 0, total: 0 },
  )

  /** Saves the draft (create or update); returns it, or null when something needs fixing. */
  async function save(source: DraftLine[] = lines, quiet = false, h: Header = header): Promise<Receipt | null> {
    const kept = source.filter((l) => !isBlank(l))
    if (kept.length !== source.length) setLines(kept.length ? kept : [blankLine()])
    const problems = validate(h, kept, linked)
    setErrors(problems)
    if (Object.keys(problems).length) {
      setGeneral(`Fix ${count(Object.keys(problems).length)} problem${Object.keys(problems).length > 1 ? 's' : ''} before saving.`)
      return null
    }
    try {
      const input = toInput(h, kept, attachment?.id ?? null, pickSupplier ? (supplier?.code ?? null) : undefined)
      const saved = code ? await updateReceipt(code, input) : await createReceipt(input)
      // The server stores the lines afresh (new ids): edit those from now on, or a hidden rate sent back by its old id is lost.
      if (saved.lines.length) setLines(fromReceipt(saved))
      setDirty(false)
      setGeneral(null)
      if (!quiet) toast.success(code ? 'Draft saved' : `Draft ${saved.code} saved`)
      return saved
    } catch (e) {
      showServerErrors(e)
      return null
    }
  }

  function showServerErrors(e: unknown) {
    const fields = fieldErrors(e)
    setErrors(fields)
    const n = Object.keys(fields).length
    const msg = n ? `The server found ${count(n)} problem${n > 1 ? 's' : ''}: see the highlighted fields.` : errorText(e)
    setGeneral(msg)
    toast.error(n ? (Object.values(fields)[0] ?? msg) : msg)
  }

  async function onSave() {
    setBusy('save')
    const saved = await save()
    setBusy(null)
    if (!saved) return
    if (!code) router.replace(href(`/receipts/${encodeURIComponent(saved.code)}`))
    else onChanged(saved)
  }

  const onPost = () => {
    // Check the form first: a receipt that can't be posted isn't offered for confirmation.
    const problems = validate(header, lines.filter((l) => !isBlank(l)), linked)
    setErrors(problems)
    if (Object.keys(problems).length) {
      setGeneral(`Fix ${count(Object.keys(problems).length)} problem${Object.keys(problems).length > 1 ? 's' : ''} before posting.`)
      return
    }
    setGeneral(null)
    confirmAction({
      title: 'Post this receipt?',
      description: `${count(lines.filter((l) => !isBlank(l)).length)} lines${anyHidden ? '' : `, ${rupee2(totals.total)}`}. The stock is added to your inventory and the receipt can’t be edited afterwards.`,
      confirmLabel: 'Post receipt',
      onConfirm: async () => {
        setBusy('post')
        try {
          // Unsaved changes are saved first; problems show on the form (the dialog closes).
          const saved = dirty || !code ? await save(lines, true) : receipt
          if (!saved) return
          try {
            const posted = await postReceipt(saved.code)
            po.reload() // the PO's received and outstanding quantities moved on
            setDirty(false)
            toast.success(`${posted.code} posted: stock added`)
            if (!code) router.replace(href(`/receipts/${encodeURIComponent(posted.code)}`))
            else onChanged(posted)
          } catch (e) {
            showServerErrors(e)
            po.reload() // e.g. the PO changed meanwhile: show what is outstanding now
            if (!code) router.replace(href(`/receipts/${encodeURIComponent(saved.code)}`))
          }
        } finally {
          setBusy(null)
        }
      },
    })
  }

  const onCancel = () =>
    confirmAction({
      title: code ? `Cancel draft ${code}?` : 'Discard this receipt?',
      description: code ? 'Nothing was added to stock. The draft is kept as cancelled.' : 'Nothing has been saved yet.',
      confirmLabel: code ? 'Cancel draft' : 'Discard',
      destructive: true,
      onConfirm: async () => {
        if (!code) {
          setDirty(false)
          router.push(href('/receipts'))
          return
        }
        try {
          const c = await cancelReceipt(code)
          setDirty(false)
          toast.success('Draft cancelled')
          onChanged(c)
        } catch (e) {
          toast.error(errorText(e))
          throw e
        }
      },
    })

  async function onUpload(file: File | undefined) {
    if (!file) return
    if (file.size > 10 * 1024 * 1024) return toast.error('The file is over 10 MB.')
    setBusy('upload')
    try {
      const f = await uploadSupplierInvoice(file)
      setAttachment({ id: String(f.id), name: f.name ?? file.name })
      touch()
      toast.success('Invoice attached. Save the draft to keep it.')
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusy(null)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  /** Reads the supplier's bill, then finds its medicines in the catalogue for the review. */
  async function onBillFile(file: File | undefined) {
    if (csvRef.current) csvRef.current.value = ''
    if (!file) return
    if (file.size > 5 * 1024 * 1024) return void toast.error('That file is over 5 MB. Save just the bill’s sheet and try again.')
    setBusy('read')
    try {
      const read = await readBill(file)
      const ask = () => matchCatalogue(read.lines.map((l) => ({ row: l.row, medicineCode: l.medicineCode, name: l.name, pack: l.pack })))
      let matches = await ask()
      // Medicines the catalogue doesn't have are added from the bill as it is (nothing to fill in), then matched.
      let autoAdded: AutoAddResult | null = null
      const unknown = billUnknowns(read.lines, new Map(matches.map((m) => [m.row, m])), read.extras)
      if (unknown.length) {
        try {
          autoAdded = await autoAddMedicines(kind === 'portal' ? 'portal' : 'admin', unknown, 'bill')
          if (autoAdded.added.length) matches = await ask()
        } catch {
          autoAdded = null // no permission (or offline): the review offers the other ways
        }
      }
      const replaces = (Object.keys(read.header) as (keyof BillHeader)[]).some((k) => read.header[k] && header[k].trim() && header[k].trim() !== read.header[k])
      setBill({ ...read, name: file.name, matches: new Map(matches.map((m) => [m.row, m])), picked: new Map(), useHeader: !replaces, autoAdded })
    } catch (e) {
      toast.error(e instanceof BillError ? e.message : errorText(e), { duration: 8000 })
    } finally {
      setBusy(null)
    }
  }

  /** After medicines were added to the catalogue from the review: match the bill's lines again. */
  async function rematchBill() {
    if (!bill) return
    const matches = await matchCatalogue(bill.lines.map((l) => ({ row: l.row, medicineCode: l.medicineCode, name: l.name, pack: l.pack })))
    setBill((b) => (b ? { ...b, matches: new Map(matches.map((m) => [m.row, m])) } : b))
  }

  /** Adds the bill's matched lines (and its invoice details), then saves the draft so the server checks every line. */
  /** Adds the bill's lines; with `accept`, also saves and posts the receipt in one go (the stock goes on the shelf). */
  async function importBill(accept = false) {
    if (!bill) return
    setBusy('import')
    try {
      const added: DraftLine[] = bill.lines.flatMap((l) => {
        const m = bill.picked.get(l.row) ?? bill.matches.get(l.row)?.medicine
        if (!m) return []
        const v = l.values
        return [{ key: newKey(), medicineCode: m.code, medicineName: m.name, pack: m.pack, price: m.price, batchNo: v.batchNo, mfgDate: v.mfgDate, expiryDate: v.expiryDate, qty: v.qty, freeQty: v.freeQty === '0' ? '' : v.freeQty, purchaseRate: v.purchaseRate, discountPct: v.discountPct === '0' ? '' : v.discountPct, gstRate: v.gstRate || (m.gstRate === null ? '' : String(m.gstRate)), mrp: v.mrp || String(m.mrp), rackLocation: v.rackLocation, poLineId: null, id: null, rateHidden: false }]
      })
      const h: Header = bill.useHeader
        ? { supplierName: bill.header.supplierName ?? header.supplierName, supplierGstin: bill.header.supplierGstin ?? header.supplierGstin, supplierInvoiceNo: bill.header.supplierInvoiceNo ?? header.supplierInvoiceNo, supplierInvoiceDate: bill.header.supplierInvoiceDate ?? header.supplierInvoiceDate }
        : header
      const next = [...lines.filter((l) => !isBlank(l)), ...added]
      setHeader(h)
      setLines(next)
      setBill(null)
      setDirty(true)
      const left = bill.lines.length - added.length
      toast.success(`${count(added.length)} line${added.length === 1 ? '' : 's'} added from ${bill.name}${left ? ` · ${count(left)} left out` : ''}`)
      // Header first: the server can only check the lines with a valid header.
      const missing = validate(h, [])
      if (missing.supplierName || missing.supplierInvoiceNo || missing.supplierInvoiceDate) {
        setErrors(validate(h, next))
        setGeneral('Lines added. Fill in the supplier and invoice, then save the draft to check them.')
        return
      }
      const saved = await save(next, false, h)
      if (saved && accept) {
        try {
          const posted = await postReceipt(saved.code)
          po.reload()
          setDirty(false)
          toast.success(`${posted.code} posted: ${count(added.length)} line${added.length === 1 ? '' : 's'} added to stock`)
          if (!code) router.replace(href(`/receipts/${encodeURIComponent(posted.code)}`))
          else onChanged(posted)
        } catch (e) {
          showServerErrors(e)
          if (!code) router.replace(href(`/receipts/${encodeURIComponent(saved.code)}`))
        }
        return
      }
      if (saved && !code) router.replace(href(`/receipts/${encodeURIComponent(saved.code)}`))
      else if (saved) onChanged(saved)
    } finally {
      setBusy(null)
    }
  }

  const err = (k: string) => errors[k] || undefined
  const lineErrorsLeft = Object.keys(errors).filter((k) => k.startsWith('lines.') && errors[k]).length

  return (
    <>
      <BackLink />
      <PageHeader
        title={code ?? 'New receipt'}
        description={code ? 'Draft: not in stock until posted.' : 'Enter the supplier invoice and what arrived. Nothing is added to stock until you post it.'}
        actions={
          <>
            <StatusBadge label={dirty ? 'Unsaved changes' : code ? 'Draft' : 'New'} tone={dirty ? 'pending' : 'neutral'} />
            <Button variant="destructive-soft" onClick={onCancel} disabled={Boolean(busy)}><Ban />{code ? 'Cancel draft' : 'Discard'}</Button>
            <Button variant="secondary" onClick={onSave} disabled={Boolean(busy)}><Save />{busy === 'save' ? 'Saving…' : 'Save draft'}</Button>
            <Button variant="success" onClick={onPost} disabled={Boolean(busy)}><CheckCircle2 />{busy === 'post' ? 'Posting…' : 'Post receipt'}</Button>
          </>
        }
      />
      {general ? <p role="alert" className="mb-4 rounded-chip bg-critical-50 px-3 py-2 text-body-sm text-critical-700">{general}</p> : null}
      {poCode ? <LinkedPoPanel code={poCode} po={po} className="mb-4" editing /> : null}

      {lines.every(isBlank) ? (
        <Panel
          title="Fill this receipt from the supplier’s Excel bill"
          description="Upload the bill your distributor sends (Marg, GoFrugal and most billing software export it) or our template. You check every line before it’s added; nothing goes into stock until you post the receipt."
          className="mb-4"
          actions={<Button variant="ghost" size="sm" onClick={() => downloadBlob('kdc-supplier-bill-template.xlsx', billTemplate())}><Download />Download template</Button>}
        >
          <FileDrop onFile={(f) => void onBillFile(f)} busy={busy === 'read'} hint="Excel (.xlsx) or CSV, up to 200 lines. Supplier, GSTIN, invoice no. and date above the table are filled in too." />
          <p className="mt-2 text-caption text-ink-400">Or type the lines in below.</p>
        </Panel>
      ) : null}

      <Panel title="Supplier invoice">
        {pickSupplier ? (
          <div className="mb-3 max-w-md">
            <Label htmlFor="r-store-supplier">Store supplier <span className="font-normal text-ink-400">(optional)</span></Label>
            <SupplierPicker
              id="r-store-supplier"
              value={supplier}
              invalid={Boolean(err('supplierCode'))}
              describedBy="r-store-supplier-hint"
              onPick={(x) => {
                setSupplier({ code: x.code, name: x.name, gstin: x.gstin })
                setHeader((h) => ({ ...h, supplierName: x.name, supplierGstin: x.gstin ?? h.supplierGstin }))
                setErrors((e) => ({ ...e, supplierCode: '', supplierName: '', supplierGstin: '' }))
                touch()
              }}
              onClear={() => {
                setSupplier(null)
                setErrors((e) => ({ ...e, supplierCode: '' }))
                touch()
              }}
            />
            <p id="r-store-supplier-hint" className={cn('mt-1 text-caption', err('supplierCode') ? 'text-critical-700' : 'text-ink-500')}>{err('supplierCode') ?? 'Links the receipt to the supplier’s history and reorder suggestions; fills the name and GSTIN.'}</p>
          </div>
        ) : null}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field id="r-supplier" label="Supplier name" required error={err('supplierName')}>
            <Input id="r-supplier" value={header.supplierName} onChange={(e) => setH('supplierName', e.target.value)} aria-invalid={Boolean(err('supplierName'))} aria-describedby={err('supplierName') ? 'r-supplier-err' : undefined} maxLength={120} />
          </Field>
          <Field id="r-gstin" label="Supplier GSTIN" error={err('supplierGstin')}>
            <Input id="r-gstin" value={header.supplierGstin} onChange={(e) => setH('supplierGstin', e.target.value.toUpperCase())} aria-invalid={Boolean(err('supplierGstin'))} aria-describedby={err('supplierGstin') ? 'r-gstin-err' : undefined} maxLength={15} className="tnum uppercase" placeholder="36ABCDE1234F1Z5" />
          </Field>
          <Field id="r-invno" label="Invoice no." required error={err('supplierInvoiceNo')}>
            <Input id="r-invno" value={header.supplierInvoiceNo} onChange={(e) => setH('supplierInvoiceNo', e.target.value)} aria-invalid={Boolean(err('supplierInvoiceNo'))} aria-describedby={err('supplierInvoiceNo') ? 'r-invno-err' : undefined} maxLength={40} className="tnum" />
          </Field>
          <Field id="r-invdate" label="Invoice date" required error={err('supplierInvoiceDate')}>
            <Input id="r-invdate" type="date" max={today()} value={header.supplierInvoiceDate} onChange={(e) => setH('supplierInvoiceDate', e.target.value)} aria-invalid={Boolean(err('supplierInvoiceDate'))} aria-describedby={err('supplierInvoiceDate') ? 'r-invdate-err' : undefined} className="tnum" />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only" id="r-file" onChange={(e) => void onUpload(e.target.files?.[0])} />
          {attachment ? (
            <>
              <span className="inline-flex items-center gap-1.5 text-body-sm text-ink-600"><Paperclip className="size-4 text-ink-400" aria-hidden />Invoice file:</span>
              <Attachment id={attachment.id} name={attachment.name} receiptCode={code && attachment.id === receipt?.attachmentFileId ? code : null} />
              <Button variant="ghost" size="sm" onClick={() => { setAttachment(null); touch() }} aria-label="Remove the invoice file"><X />Remove</Button>
            </>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()} disabled={busy === 'upload'}>
              <Upload />
              {busy === 'upload' ? 'Uploading…' : 'Attach supplier invoice (PDF or photo)'}
            </Button>
          )}
          {err('attachmentFileId') ? <span className="text-caption text-critical-700">{err('attachmentFileId')}</span> : null}
        </div>
      </Panel>

      <Panel
        title={`Lines (${count(lines.filter((l) => !isBlank(l)).length)})`}
        description="Quantities are in packs. Rate is the purchase price per pack before GST; free packs aren’t charged."
        className="mt-4"
        flush
        actions={
          <span className="flex flex-wrap gap-2">
            <input ref={csvRef} type="file" accept=".xlsx,.xls,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" id="r-csv" onChange={(e) => void onBillFile(e.target.files?.[0])} />
            <Button variant="ghost" size="sm" onClick={() => downloadBlob('kdc-supplier-bill-template.xlsx', billTemplate())}><FileText />Bill template (XLSX)</Button>
            <Button variant="secondary" size="sm" onClick={() => csvRef.current?.click()} disabled={Boolean(busy)}><FileSpreadsheet />{busy === 'read' ? 'Reading the bill…' : 'Upload supplier bill'}</Button>
          </span>
        }
      >
        {err('lines') ? <p className="px-4 pb-2 text-caption text-critical-700">{err('lines')}</p> : null}
        {lineErrorsLeft ? <p className="px-4 pb-2 text-caption text-critical-700" role="status">{count(lineErrorsLeft)} line field{lineErrorsLeft > 1 ? 's' : ''} need{lineErrorsLeft > 1 ? '' : 's'} attention.</p> : null}
        <div className="scrollbar-thin relative overflow-x-auto">
          <table className="w-full min-w-[1180px] text-body-sm">
            <caption className="sr-only">Receipt lines</caption>
            <thead>
              <tr className="border-b border-ink-50 text-left text-caption text-ink-400">
                <th scope="col" className="w-8 py-2 pl-4 font-medium">#</th>
                <th scope="col" className="px-2 py-2 font-medium">Medicine *</th>
                <th scope="col" className="px-2 py-2 font-medium">Batch no. *</th>
                <th scope="col" className="px-2 py-2 font-medium">Mfg</th>
                <th scope="col" className="px-2 py-2 font-medium">Expiry *</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Qty *</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Free</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Rate ₹ *</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Disc. %</th>
                <th scope="col" className="px-2 py-2 font-medium">GST *</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">MRP ₹ *</th>
                <th scope="col" className="px-2 py-2 font-medium">Rack</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Amount</th>
                <th scope="col" className="py-2 pr-4"><span className="sr-only">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => {
                const n = i + 1
                const a = lineAmounts({ qty: numOr(l.qty), purchaseRate: numOr(l.purchaseRate), discountPct: numOr(l.discountPct), gstRate: numOr(l.gstRate) })
                const hidden = l.rateHidden && l.purchaseRate === ''
                const cell = (f: keyof DraftLine, label: string, props: React.ComponentProps<'input'> = {}) => {
                  const e = err(`lines.${i}.${f}`)
                  const id = `line-${l.key}-${f}`
                  return (
                    <td className="px-2 py-1.5 align-top">
                      <Input id={id} value={String(l[f] ?? '')} onChange={(ev) => setL(i, { [f]: ev.target.value } as Partial<DraftLine>)} aria-label={`Line ${n} ${label}`} aria-invalid={Boolean(e)} aria-describedby={e ? `${id}-err` : undefined} {...props} className={cn('h-8 px-2 text-body-sm', props.className)} />
                      {e ? <p id={`${id}-err`} className="mt-0.5 max-w-[160px] text-micro text-critical-700">{e}</p> : null}
                    </td>
                  )
                }
                // Errors about the row itself (wrong medicine, not a line of the PO) show under the medicine.
                const medErr = err(`lines.${i}.medicineCode`) ?? err(`lines.${i}.poLineId`) ?? err(`lines.${i}`)
                return (
                  <tr key={l.key} className={cn('border-b border-ink-50', Object.keys(errors).some((k) => k.startsWith(`lines.${i}.`) || k === `lines.${i}`) && 'bg-critical-50/40')}>
                    <td className="tnum py-1.5 pl-4 align-top text-caption leading-8 text-ink-400">{n}</td>
                    <td className="px-2 py-1.5 align-top">
                      <MedicinePicker
                        label={`Line ${n} medicine`}
                        value={l.medicineCode ? { code: l.medicineCode, name: l.medicineName, pack: l.pack } : null}
                        invalid={Boolean(medErr)}
                        describedBy={medErr ? `line-${l.key}-med-err` : undefined}
                        onPick={(m) => setL(i, { medicineCode: m.code, medicineName: m.name, pack: m.pack, price: m.price, gstRate: l.gstRate || (m.gstRate !== null ? String(m.gstRate) : ''), mrp: l.mrp || (m.mrp ? String(m.mrp) : '') })}
                        onClear={() => setL(i, { medicineCode: '', medicineName: '', pack: '', price: null })}
                      />
                      {medErr ? <p id={`line-${l.key}-med-err`} className="mt-0.5 max-w-[220px] text-micro text-critical-700">{medErr}</p> : null}
                      {l.poLineId ? <p className="tnum mt-0.5 text-micro text-brand-700">PO line{linked?.outstanding.has(l.poLineId) ? ` · ${linked.outstanding.get(l.poLineId)} outstanding` : ''}</p> : null}
                    </td>
                    {cell('batchNo', 'batch number', { maxLength: 40, className: 'w-28 uppercase' })}
                    {cell('mfgDate', 'manufacturing date', { type: 'date', className: 'w-36 tnum' })}
                    {cell('expiryDate', 'expiry date', { type: 'date', min: today(), className: 'w-36 tnum' })}
                    {cell('qty', 'quantity in packs', { type: 'number', min: 1, step: 1, inputMode: 'numeric', className: 'w-20 text-right tnum', title: l.poLineId && linked?.outstanding.has(l.poLineId) ? `${linked.outstanding.get(l.poLineId)} outstanding on ${poCode}` : undefined })}
                    {cell('freeQty', 'free packs', { type: 'number', min: 0, step: 1, inputMode: 'numeric', className: 'w-16 text-right tnum' })}
                    {cell('purchaseRate', 'purchase rate per pack', { type: 'number', min: 0, step: 'any', inputMode: 'decimal', className: 'w-24 text-right tnum', ...(hidden ? { placeholder: 'Saved', title: 'Saved rate (hidden: you don’t have cost access). Leave blank to keep it, or type the rate from the bill.' } : {}) })}
                    {cell('discountPct', 'discount percent', { type: 'number', min: 0, max: 100, step: 'any', inputMode: 'decimal', className: 'w-16 text-right tnum', ...(hidden ? { placeholder: 'Saved', disabled: true, title: 'Kept with the saved rate' } : {}) })}
                    <td className="px-2 py-1.5 align-top">
                      <Select value={l.gstRate} onValueChange={(v) => setL(i, { gstRate: v })} options={GST_RATES.map((r) => ({ value: String(r), label: `${r}%` }))} placeholder="—" ariaLabel={`Line ${n} GST rate`} invalid={Boolean(err(`lines.${i}.gstRate`))} className="h-8 w-20" />
                      {err(`lines.${i}.gstRate`) ? <p className="mt-0.5 max-w-[100px] text-micro text-critical-700">{err(`lines.${i}.gstRate`)}</p> : null}
                    </td>
                    {cell('mrp', 'MRP per pack', { type: 'number', min: 0, step: 'any', inputMode: 'decimal', className: 'w-24 text-right tnum' })}
                    {cell('rackLocation', 'rack location', { maxLength: 40, className: 'w-20' })}
                    <td className="tnum px-2 py-1.5 text-right align-top leading-8 whitespace-nowrap text-ink-800">{hidden ? <span className="text-ink-300">—</span> : rupee2(a.total)}</td>
                    <td className="py-1.5 pr-4 align-top">
                      <Button variant="ghost" size="icon-sm" onClick={() => removeLine(i)} aria-label={`Remove line ${n}`}><Trash2 /></Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-50 px-4 py-3">
          <Button variant="secondary" size="sm" onClick={() => { setLines((ls) => [...ls, blankLine()]); touch() }}><Plus />Add line</Button>
          {anyHidden ? <span className="text-caption text-ink-400">Totals are hidden while some rates are hidden from you.</span> : <Totals {...totals} />}
        </div>
      </Panel>

      <BillReview data={bill} current={header} canAsk={kind === 'portal'} addMode={kind === 'portal' ? 'request' : can('pharmacy.edit') ? 'catalogue' : null} onRematch={rematchBill} busy={busy === 'import'} onChange={setBill} onClose={() => setBill(null)} onImport={() => void importBill()} onAccept={() => void importBill(true)} />
    </>
  )
}

function Field({ id, label, required, error, children }: { id: string; label: string; required?: boolean; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <Label htmlFor={id}>
        {label}
        {required ? <span className="text-critical-600"> *</span> : null}
      </Label>
      {children}
      {error ? <p id={`${id}-err`} className="mt-1 text-caption text-critical-700">{error}</p> : null}
    </div>
  )
}

interface ReviewedBill extends Bill {
  name: string
  matches: Map<number, CatalogueMatch>
  /** Medicines chosen in the review for lines the server couldn't match (or to correct one). */
  picked: Map<number, MatchedMedicine>
  /** Fill the receipt's supplier and invoice from the bill. */
  useHeader: boolean
  /** Medicines the bill named that the catalogue lacked, added from it when it was read. */
  autoAdded: AutoAddResult | null
}

/** The bill's lines with no medicine, once per name + pack, as catalogue rows: only what the bill says. */
function billUnknowns(lines: BillLine[], matches: Map<number, CatalogueMatch>, extras: Bill['extras']): CatalogueRow[] {
  const seen = new Set<string>()
  return lines.flatMap((l) => {
    const key = `${(l.name ?? '').toLowerCase()}|${(l.pack ?? '').toLowerCase()}`
    if (matches.get(l.row)?.medicine || !l.name || seen.has(key)) return []
    seen.add(key)
    return [{ row: l.row, name: l.name, ...(l.pack ? { pack: l.pack } : {}), ...namedDetails(l.name, l.pack), ...(l.values.mrp ? { mrp: l.values.mrp } : {}), ...(l.values.gstRate ? { gstRate: l.values.gstRate } : {}), ...extras.get(l.row) }]
  })
}

const money2 = (v: string) => (v ? `₹${Number(v).toFixed(2)}` : '—')

/** The bill's lines without a medicine, as catalogue rows (one per name + pack): what the bill says, the rest left to fill. */
function missingRows(data: ReviewedBill, medicineOf: (row: number) => MatchedMedicine | null): TemplateRow[] {
  const seen = new Set<string>()
  return data.lines.flatMap((l) => {
    const key = `${(l.name ?? '').toLowerCase()}|${(l.pack ?? '').toLowerCase()}`
    if (medicineOf(l.row) || !l.name || seen.has(key) || data.autoAdded?.skipped.some((s) => s.row === l.row)) return []
    seen.add(key)
    const strength = /(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu|%)\b/i.exec(l.name)
    const form = /\b(tab|tablet|cap|capsule|syrup|syp|susp|suspension|inj|injection|ointment|cream|gel|drops|inhaler|powder|sachet|solution|spray)s?\b/i.exec(`${l.name} ${l.pack ?? ''}`)?.[1].toLowerCase()
    const FORMS: Record<string, string> = { tab: 'Tablet', cap: 'Capsule', syp: 'Syrup', susp: 'Suspension', inj: 'Injection' }
    const units = /^(\d+)\s*(tab|tablet|cap|capsule)s?$/i.exec((l.pack ?? '').trim())
    return [{
      name: l.name,
      pack: l.pack,
      strength: strength ? `${strength[1]} ${strength[2].toLowerCase()}` : null,
      dosageForm: form ? (FORMS[form] ?? form[0].toUpperCase() + form.slice(1)) : null,
      unitsPerPack: units ? Number(units[1]) : null,
      mrp: l.values.mrp ? Number(l.values.mrp) : null,
      gstRate: l.values.gstRate ? Number(l.values.gstRate) : null,
    }]
  })
}

/** The bill as read: invoice details, each line's medicine (matched, or to choose), and what's wrong. */
function BillReview({ data, current, canAsk, addMode, onRematch, busy, onChange, onClose, onImport, onAccept }: { onAccept: () => void; data: ReviewedBill | null; current: Header; canAsk: boolean; addMode: 'catalogue' | 'request' | null; onRematch: () => Promise<void>; busy: boolean; onChange: (b: ReviewedBill) => void; onClose: () => void; onImport: () => void }) {
  const [picking, setPicking] = useState<number | null>(null)
  const [filter, setFilter] = useState<'all' | 'choose' | 'problems'>('all')
  const [adding, setAdding] = useState<MissingMedicine[] | null>(null)
  if (!data) return <Dialog open={false} onOpenChange={() => undefined}>{null}</Dialog>
  const medicineOf = (row: number) => data.picked.get(row) ?? data.matches.get(row)?.medicine ?? null
  const pick = (row: number, m: MatchedMedicine) => {
    const picked = new Map(data.picked)
    picked.set(row, m)
    onChange({ ...data, picked })
    setPicking(null)
  }
  const ready = data.lines.filter((l) => medicineOf(l.row)).length
  const unmatched = data.lines.length - ready
  // Lines the server already declined to add (e.g. no MRP): the note says why; nothing to ask KDC+ for.
  const askable = data.lines.filter((l) => !medicineOf(l.row) && !data.autoAdded?.skipped.some((s) => s.row === l.row)).length
  const head = data.useHeader ? { ...current, ...Object.fromEntries(Object.entries(data.header).filter(([, v]) => v)) } : current
  // One-click accept: every line has its medicine and no problems, and the bill says who and which invoice.
  const canAccept = !unmatched && data.lines.every((l) => !l.problems.length) && Boolean(head.supplierName && head.supplierInvoiceNo && head.supplierInvoiceDate)
  const problems = data.lines.filter((l) => l.problems.length).length
  const headerKeys = (Object.keys(data.header) as (keyof BillHeader)[]).filter((k) => data.header[k])
  const shown = data.lines.filter((l) => (filter === 'choose' ? !medicineOf(l.row) : filter === 'problems' ? l.problems.length > 0 : true))
  const packs = data.lines.reduce((t, l) => t + (medicineOf(l.row) ? Number(l.values.qty || 0) + Number(l.values.freeQty || 0) : 0), 0)
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent title="Review the supplier bill" description={`${data.name}${data.sheetName ? ` · sheet “${data.sheetName}”` : ''}. ${canAccept ? "Everything on the bill is matched: Accept adds it to your stock in one step." : "Check the medicines before they’re added; nothing goes into stock until you post the receipt."}`} className="max-w-6xl">
        <DialogBody className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              { label: 'Lines on the bill', value: count(data.lines.length), tone: 'text-ink-900' },
              { label: 'Medicine found', value: count(ready), tone: 'text-vital-700' },
              { label: 'Choose a medicine', value: count(unmatched), tone: unmatched ? 'text-caution-700' : 'text-ink-400' },
              { label: 'Packs (incl. free)', value: count(packs), tone: 'text-ink-900' },
            ].map((t) => (
              <div key={t.label} className="rounded-tile bg-ink-50/70 px-4 py-3 ring-1 ring-ink-100">
                <p className="text-caption text-ink-500">{t.label}</p>
                <p className={cn('tnum font-display text-title-md', t.tone)}>{t.value}</p>
              </div>
            ))}
          </div>

          {headerKeys.length ? (
            <div className="rounded-tile bg-brand-50/50 px-4 py-3 ring-1 ring-brand-100">
              <label className="flex items-center gap-2 text-body-sm font-semibold text-ink-800">
                <input type="checkbox" className="size-4 accent-brand-600" checked={data.useHeader} onChange={(e) => onChange({ ...data, useHeader: e.target.checked })} />
                Fill the supplier and invoice from the bill
              </label>
              <dl className="mt-2 grid gap-x-6 gap-y-1 text-body-sm sm:grid-cols-2 lg:grid-cols-4">
                {headerKeys.map((k) => (
                  <div key={k}>
                    <dt className="text-caption text-ink-500">{HEADER_LABEL[k]}</dt>
                    <dd className="font-medium text-ink-900">{k === 'supplierInvoiceDate' ? date(data.header[k]!) : data.header[k]}</dd>
                    {data.useHeader && current[k].trim() && current[k].trim() !== data.header[k] ? <dd className="text-micro text-caution-700">Replaces “{current[k]}”</dd> : null}
                  </div>
                ))}
              </dl>
            </div>
          ) : (
            <p className="rounded-tile bg-ink-50/70 px-4 py-2.5 text-caption text-ink-500">No supplier or invoice details found above the table: fill them in on the receipt.</p>
          )}

          {data.notes.map((n) => <p key={n} className="flex items-start gap-2 text-caption text-ink-500"><AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-caution-600" />{n}</p>)}

          {data.autoAdded?.added.length || data.autoAdded?.skipped.length ? <AutoAddedNote result={data.autoAdded} portal={canAsk} doc="bill" /> : null}

          {askable ? (
            <div className="flex flex-wrap items-start gap-3 rounded-tile bg-caution-50 px-4 py-3 ring-1 ring-caution-100">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-caution-600" aria-hidden />
              <div className="min-w-0 flex-1 text-body-sm text-ink-700">
                <p className="font-semibold text-ink-900">{count(askable)} medicine{askable === 1 ? ' isn’t' : 's aren’t'} in the KDC+ catalogue yet</p>
                <p className="mt-0.5 text-caption text-ink-600">
                  {addMode === 'catalogue'
                    ? 'Add them here: check the generic name, brand, category and prescription, and the lines are matched straight away. Or pick an existing one with “Search the catalogue”.'
                    : canAsk
                      ? 'Send them to KDC+ in one go (filled in from the bill), or pick an existing one with “Search the catalogue”. Once KDC+ approves them, upload this bill again; the lines already matched can be added now.'
                      : 'Pick the right one with “Search the catalogue”, or download them as a catalogue sheet for someone with catalogue access to import.'}
                </p>
              </div>
              <span className="flex flex-wrap gap-2">
                {addMode ? <Button size="sm" onClick={() => setAdding(missingRows(data, medicineOf).map((r) => withExtras({ name: String(r.name ?? ''), pack: String(r.pack ?? ''), mrp: typeof r.mrp === 'number' ? r.mrp : null, gstRate: typeof r.gstRate === 'number' ? r.gstRate : null }, data.extras.get(data.lines.find((l) => l.name === r.name && (l.pack ?? '') === (r.pack ?? ''))?.row ?? -1))))}><Plus />{addMode === 'catalogue' ? `Add ${count(unmatched)} missing medicine${unmatched === 1 ? '' : 's'}` : `Ask KDC+ to add ${unmatched === 1 ? 'it' : `all ${count(unmatched)}`}`}</Button> : null}
                <Button variant="ghost" size="sm" onClick={() => downloadBlob('kdc-medicines-to-add.xlsx', catalogueTemplate(missingRows(data, medicineOf)))}><Download />Catalogue sheet</Button>
              </span>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Show lines">
            {([['all', `All ${data.lines.length}`], ['choose', `Choose a medicine ${unmatched}`], ['problems', `Problems ${problems}`]] as const).map(([k, label]) => (
              <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k} className={cn('rounded-full px-3 py-1 text-caption font-medium ring-1 transition-colors', filter === k ? 'bg-ink-900 text-white ring-ink-900' : 'bg-white text-ink-600 ring-ink-200 hover:bg-ink-50')}>{label}</button>
            ))}
          </div>

          <div className="scrollbar-thin max-h-[48vh] overflow-auto rounded-tile ring-1 ring-ink-100">
            <table className="w-full min-w-[980px] text-caption">
              <caption className="sr-only">Lines on the bill</caption>
              <thead className="sticky top-0 z-10 bg-ink-50 text-left text-ink-500">
                <tr>{['Row', 'Medicine', 'Batch', 'Expiry', 'Qty + free', 'Rate', 'Disc', 'GST', 'MRP', ''].map((h) => <th key={h} scope="col" className="px-2.5 py-2 font-medium whitespace-nowrap">{h}</th>)}</tr>
              </thead>
              <tbody className="tnum divide-y divide-ink-50">
                {shown.map((l) => {
                  const match = data.matches.get(l.row)
                  const m = medicineOf(l.row)
                  const chosen = data.picked.has(l.row)
                  const v = l.values
                  return (
                    <tr key={l.row} className={cn('align-top', !m ? 'bg-caution-50/40' : l.problems.length ? 'bg-critical-50/40' : undefined)}>
                      <td className="px-2.5 py-2 text-ink-400">{l.row}</td>
                      <td className="min-w-[280px] px-2.5 py-2">
                        {m && picking !== l.row ? (
                          <div className="flex items-start gap-2">
                            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-vital-600" aria-hidden />
                            <div className="min-w-0">
                              <p className="font-semibold text-ink-900">{m.name}</p>
                              <p className="text-ink-500">{m.pack}{l.name && l.name.toLowerCase() !== m.name.toLowerCase() ? <> · bill: “{l.name}”</> : null}</p>
                              {!chosen && match?.match === 'similar' ? <p className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-caution-50 px-2 py-0.5 text-micro font-medium text-caution-700"><Sparkles className="size-3" />Similar name: check it</p> : null}
                            </div>
                            <button type="button" onClick={() => setPicking(l.row)} className="ml-auto shrink-0 text-brand-700 hover:underline">Change</button>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <p className="font-semibold text-caution-800">{l.name ?? l.medicineCode ?? 'No name'}{l.pack ? <span className="font-normal text-ink-500"> · {l.pack}</span> : null}</p>
                            {match?.candidates.length && picking !== l.row ? (
                              <div className="flex flex-wrap gap-1">
                                <span className="text-ink-500">Did you mean</span>
                                {match.candidates.map((c) => <button key={c.code} type="button" onClick={() => pick(l.row, c)} className="rounded-full bg-white px-2 py-0.5 font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">{c.name} · {c.pack}</button>)}
                              </div>
                            ) : null}
                            {picking === l.row ? (
                              <div className="flex items-start gap-2">
                                <div className="flex-1"><MedicinePicker value={null} label={`Medicine for row ${l.row}`} onPick={(c) => pick(l.row, { code: c.code, name: c.name, pack: c.pack, strength: c.strength, price: c.price, mrp: c.mrp, gstRate: c.gstRate })} onClear={() => undefined} /></div>
                                <Button variant="ghost" size="sm" onClick={() => setPicking(null)}>Cancel</Button>
                              </div>
                            ) : (
                              <span className="flex flex-wrap gap-x-3 gap-y-1">
                                <button type="button" onClick={() => setPicking(l.row)} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline"><Search className="size-3.5" />Search the catalogue</button>
                                {canAsk && l.name && !match?.candidates.length ? (
                                  <button type="button" onClick={() => void askForMedicine(undefined, { name: l.name ?? '', pack: l.pack ?? '', mrp: l.values.mrp ? Number(l.values.mrp) : undefined, price: l.values.mrp ? Number(l.values.mrp) : undefined, gstRate: l.values.gstRate ? Number(l.values.gstRate) : undefined })} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline"><Plus className="size-3.5" />Not in the catalogue? Ask KDC+ to add it</button>
                                ) : null}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-2 font-medium whitespace-nowrap text-ink-800">{v.batchNo || '—'}</td>
                      <td className="px-2.5 py-2 whitespace-nowrap">{v.expiryDate ? date(v.expiryDate) : '—'}</td>
                      <td className="px-2.5 py-2 whitespace-nowrap">{v.qty || '—'}{v.freeQty && v.freeQty !== '0' ? <span className="text-vital-700"> + {v.freeQty}</span> : null}</td>
                      <td className="px-2.5 py-2 whitespace-nowrap">{money2(v.purchaseRate)}</td>
                      <td className="px-2.5 py-2 whitespace-nowrap">{v.discountPct && v.discountPct !== '0' ? `${v.discountPct}%` : '—'}</td>
                      <td className="px-2.5 py-2 whitespace-nowrap">{v.gstRate ? `${v.gstRate}%` : m?.gstRate != null ? <span className="text-ink-400">{m.gstRate}%*</span> : '—'}</td>
                      <td className="px-2.5 py-2 whitespace-nowrap">{v.mrp ? money2(v.mrp) : m ? <span className="text-ink-400">₹{m.mrp.toFixed(2)}*</span> : '—'}</td>
                      <td className="max-w-[220px] px-2.5 py-2 text-critical-700">{l.problems.join('; ')}</td>
                    </tr>
                  )
                })}
                {!shown.length ? <tr><td colSpan={10} className="px-3 py-6 text-center text-ink-400">Nothing here.</td></tr> : null}
              </tbody>
            </table>
          </div>
          <p className="text-micro text-ink-400">* Not on the bill: taken from the KDC+ catalogue. Problems on a line can be fixed in the receipt after it’s added; the server checks every line when the draft is saved.</p>
        </DialogBody>
        {addMode ? <AddMissingMedicines medicines={adding ?? []} mode={addMode} source="bill" open={Boolean(adding)} onClose={() => setAdding(null)} onAdded={addMode === 'catalogue' ? onRematch : () => undefined} /> : null}
        <DialogFooter>
          <span className="mr-auto text-caption text-ink-500">{unmatched ? `${count(unmatched)} line${unmatched === 1 ? '' : 's'} without a medicine will be left out: add ${unmatched === 1 ? 'it' : 'them'} by hand once KDC+ adds the medicine.` : 'Every line has its medicine.'}</span>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          {canAccept ? (
            <>
              <Button variant="secondary" onClick={onImport} disabled={busy}>Edit before posting</Button>
              <Button variant="success" onClick={onAccept} disabled={busy}><CheckCircle2 />{busy ? 'Adding to stock…' : `Accept: add ${count(ready)} line${ready === 1 ? '' : 's'} to stock`}</Button>
            </>
          ) : (
            <Button onClick={onImport} disabled={busy || !ready}><Upload />{busy ? 'Adding…' : ready ? `Add ${count(ready)} line${ready === 1 ? '' : 's'} to the receipt` : 'No line has its medicine yet'}</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** After a file named medicines the catalogue lacked: what was added from it, and what couldn't be. */
export function AutoAddedNote({ result, portal, doc }: { result: AutoAddResult; portal: boolean; doc: 'bill' | 'stock file' }) {
  const n = result.added.length
  const filled = result.added.filter((a) => a.warnings.length).length
  return (
    <div className="rounded-tile bg-vital-50 px-4 py-3 text-body-sm text-ink-700 ring-1 ring-vital-100" role="status">
      <p className={n ? 'font-semibold text-vital-800' : 'font-semibold text-caution-800'}>
        {n ? `${count(n)} new medicine${n === 1 ? '' : 's'} added to the KDC+ catalogue from this ${doc}` : `New medicines in this ${doc} couldn’t be added`}
      </p>
      {n ? <p className="mt-0.5 text-caption text-ink-600">
        {n === 1 ? 'It’s' : 'They’re'} matched below and patients can find {n === 1 ? 'it' : 'them'} in the app.
        {filled ? ` What the ${doc} didn’t say was filled in on the safe side (category General, prescription required, GST 5%); ` : ' '}
        {portal ? 'KDC+ reviews them (Medicine requests → Added).' : 'Complete them any time in Pharmacy → Medicines.'}
      </p> : null}
      {result.newCategories?.length ? (
        <p className="mt-1 text-caption text-vital-800">
          New {result.newCategories.length === 1 ? 'category' : 'categories'} created from the {doc}: {newCategoriesText(result.newCategories)}.
        </p>
      ) : null}
      {result.skipped.length ? (
        <p className="mt-1 text-caption text-caution-800">
          Not added: {result.skipped.slice(0, 5).map((s) => `${s.name || `row ${s.row}`} (${s.reason})`).join('; ')}
          {result.skipped.length > 5 ? ` and ${count(result.skipped.length - 5)} more` : ''}.
        </p>
      ) : null}
    </div>
  )
}
