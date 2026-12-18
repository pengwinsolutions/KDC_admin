'use client'
/**
 * Adding a prescription to the order (the app's UploadScreen): upload a photo or PDF
 * (POST /files, purpose prescription_upload; a pharmacist verifies it), or use a KDC+
 * prescription, which covers the medicines it lists.
 */
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { Check, CheckCircle2, FileText, ImageIcon, Info, Loader2, Plus, ScrollText, UploadCloud, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { date } from '@/lib/format'
import { Badge, CardSkeleton, FlowLayout, PageHeader, Section, Stepper, SummaryCard, rupees } from '@/features/patient-portal/ui/premium'
import { deleteUpload, prescribedCovers, uploadPrescription } from '@/services/portal/patient-pharmacy'
import type { PrescriptionView } from '@/services/portal/patient'
import { cart, rxCoverage, useCart, useCartStore } from './cart'
import { activePrescriptions, kdcRx, orderPrescription } from './prescribed'
import { usePharmacyRules } from './parts'
import { billRows, flowSteps, useCartBill } from './CartScreen'

const sizeText = (b: number) => (b >= 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)
const TYPE_LABEL: Record<string, string> = { 'image/jpeg': 'JPG', 'image/png': 'PNG', 'image/heic': 'HEIC', 'image/webp': 'WEBP', 'application/pdf': 'PDF' }

export function PrescriptionScreen() {
  const router = useRouter()
  const { lines, rx, ready } = useCart()
  const { bill, rate } = useCartBill()
  const rules = usePharmacyRules()
  const prescriptions = useResource(activePrescriptions)
  const input = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState<{ name: string } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [busyRx, setBusyRx] = useState<string | null>(null)
  const coverage = rxCoverage(lines, rx)
  const types = rules?.uploadTypes ?? ['image/jpeg', 'image/png', 'image/heic', 'application/pdf']
  const maxMb = rules?.maxUploadMb ?? 10

  const receive = async (file: File | undefined) => {
    if (!file || uploading) return
    // The server checks the real type and size; this only saves a wasted upload.
    if (file.size > maxMb * 1_048_576) return toast.error(`That file is over ${maxMb} MB. Choose a smaller one.`)
    if (file.type && !types.includes(file.type)) return toast.error(`Upload a ${types.map((t) => TYPE_LABEL[t] ?? t).join(', ')} file.`)
    setUploading({ name: file.name })
    try {
      const up = await uploadPrescription(file)
      const previous = currentUploadId()
      cart.attach({ source: 'upload', fileId: up.id, name: up.name || file.name, sizeBytes: up.sizeBytes, mime: up.mime, uploadedAt: new Date().toISOString() })
      if (previous) void deleteUpload(previous).catch(() => undefined)
      toast.success('Prescription uploaded', { description: 'Our pharmacist reviews it before dispatch.' })
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setUploading(null)
      if (input.current) input.current.value = ''
    }
  }

  const removeUpload = () => {
    if (rx?.source !== 'upload') return
    const id = rx.fileId
    cart.attach(null)
    void deleteUpload(id).catch(() => undefined)
  }

  const chooseRx = (p: PrescriptionView) => {
    const previous = currentUploadId()
    cart.attach(kdcRx(p))
    if (previous) void deleteUpload(previous).catch(() => undefined)
    toast.success('Prescription added', { description: `${p.doctor.name} · ${p.code}` })
  }

  const addAll = async (p: PrescriptionView) => {
    if (busyRx) return
    setBusyRx(p.code)
    try {
      // An uploaded prescription stays on the order (it covers everything); "Use for this order" switches to this one.
      const kept = currentUploadId()
      const n = await orderPrescription(p)
      toast[n ? 'success' : 'message'](n ? `${n} ${n === 1 ? 'medicine' : 'medicines'} added to your cart` : 'None of these medicines are sold on KDC+ right now.', n && kept ? { description: 'Your uploaded prescription stays attached to this order.' } : undefined)
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusyRx(null)
    }
  }

  const finish = () => {
    if (!lines.length) {
      if (!rx) return toast.message('Add a prescription to continue')
      toast.success('Prescription attached. Now add the medicines you need.')
      return router.push('/my/pharmacy/search')
    }
    if (!coverage.covered) return toast.message('Add a prescription to continue')
    router.push('/my/pharmacy/checkout')
  }

  return (
    <>
      <PageHeader title="Upload prescription" subtitle="A photo or PDF of a valid prescription, or one from your KDC+ consultations." back={{ href: lines.length ? '/my/pharmacy/cart' : '/my/pharmacy', label: lines.length ? 'Cart' : 'Pharmacy' }} />
      {lines.length ? <Stepper steps={flowSteps(rules?.pickup)} current={1} /> : null}
      <FlowLayout
        summary={
          <SummaryCard
            title={lines.length ? 'Your order' : 'Prescription'}
            lead={
              coverage.required ? (
                coverage.covered ? (
                  <Badge tone="vital" dot>
                    Prescription medicines covered
                  </Badge>
                ) : (
                  <p className="text-body-sm text-critical-700">Still needs a prescription: {coverage.missing.map((m) => m.name).join(', ')}</p>
                )
              ) : lines.length ? (
                <p className="text-body-sm text-ink-500">Nothing in your cart needs a prescription.</p>
              ) : (
                <p className="text-body-sm text-ink-500">Upload your prescription first, then add the medicines on it.</p>
              )
            }
            rows={lines.length ? billRows(lines, bill, rate?.plan ?? null, rules?.pickup) : []}
            total={lines.length ? (bill?.total ?? 0) : undefined}
            totalLabel="Total payable"
            action={
              <Button size="lg" className="w-full shadow-cta" onClick={finish} disabled={!ready || Boolean(uploading)}>
                Continue
              </Button>
            }
          />
        }
      >
        <Section title="Upload a prescription" description={`${types.map((t) => TYPE_LABEL[t] ?? t).join(', ')} · up to ${maxMb} MB`}>
          {rx?.source === 'upload' ? (
            <div className="mb-4 flex items-center gap-4 rounded-tile bg-vital-50/70 p-4 ring-1 ring-inset ring-vital-100">
              <span className="grid size-12 shrink-0 place-items-center rounded-[12px] bg-white text-vital-600 shadow-tile">{rx.mime === 'application/pdf' ? <FileText className="size-6" /> : <ImageIcon className="size-6" />}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-body-sm font-bold text-ink-900">{rx.name}</p>
                <p className="text-caption text-ink-500">
                  {sizeText(rx.sizeBytes)} · Uploaded · our pharmacist checks it before dispatch
                </p>
              </div>
              <CheckCircle2 className="size-5 shrink-0 text-vital-600" aria-hidden />
              <button type="button" onClick={removeUpload} aria-label="Remove uploaded prescription" className="grid size-8 place-items-center rounded-chip text-ink-400 hover:bg-white hover:text-critical-700">
                <X className="size-4" />
              </button>
            </div>
          ) : null}
          <label
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              void receive(e.dataTransfer.files?.[0])
            }}
            className={cn(
              'flex cursor-pointer flex-col items-center justify-center rounded-tile border-2 border-dashed px-6 py-10 text-center transition-colors focus-within:outline-2 focus-within:outline-brand-600',
              dragging ? 'border-brand-500 bg-brand-50' : 'border-ink-100 bg-ink-50/40 hover:border-brand-300 hover:bg-brand-50/40',
              uploading && 'pointer-events-none opacity-70',
            )}
          >
            <input ref={input} type="file" accept={types.join(',')} className="sr-only" onChange={(e) => void receive(e.target.files?.[0])} disabled={Boolean(uploading)} />
            {uploading ? <Loader2 className="size-9 animate-spin text-brand-600" /> : <UploadCloud className="size-9 text-brand-600" />}
            <span className="mt-3 font-display text-body-lg font-bold text-ink-900">{uploading ? `Uploading ${uploading.name}…` : rx?.source === 'upload' ? 'Replace with another file' : 'Drop your prescription here'}</span>
            <span className="mt-1 text-body-sm text-ink-500">{uploading ? 'This takes a few seconds.' : 'or click to choose a photo or PDF from your computer'}</span>
          </label>
          <div className="mt-4 flex gap-3 rounded-tile bg-brand-50 p-4 text-brand-800" role="note">
            <Info className="mt-0.5 size-4 shrink-0" />
            <p className="text-body-sm">
              <span className="font-bold">What makes a valid prescription: </span>
              it must show the doctor’s name and registration number, the date, your name, and the medicines with dosage.
            </p>
          </div>
        </Section>

        <Section title="Or use a KDC+ prescription" description="Prescriptions from your KDC+ consultations cover the medicines they list.">
          {prescriptions.loading ? (
            <CardSkeleton rows={2} className="shadow-none" />
          ) : prescriptions.error ? (
            <p className="text-body-sm text-critical-700" role="alert">
              {prescriptions.error}{' '}
              <button type="button" className="font-semibold underline" onClick={prescriptions.reload}>
                Try again
              </button>
            </p>
          ) : !prescriptions.data?.length ? (
            <div className="flex items-center gap-3 rounded-tile bg-ink-50/60 p-4">
              <ScrollText className="size-5 shrink-0 text-ink-400" />
              <p className="text-body-sm text-ink-500">
                No active KDC+ prescriptions. After a consultation, your doctor’s prescription appears here.{' '}
                <Link href="/my/doctors" className="font-semibold text-brand-700 hover:underline">
                  Book a doctor
                </Link>
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {prescriptions.data.map((p) => {
                const on = rx?.source === 'kdc' && rx.code === p.code
                const rxLines = lines.filter((l) => l.item.rxRequired)
                const covers = rxLines.filter((l) => p.items.some((i) => prescribedCovers(i, l.item)))
                return (
                  <li key={p.code} className={cn('rounded-tile p-4 ring-1 ring-inset transition-colors', on ? 'bg-vital-50/60 ring-vital-200' : 'bg-white ring-ink-100')}>
                    <div className="flex flex-wrap items-start gap-3">
                      <span className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-vital-50 text-vital-600">
                        <FileText className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-body-sm font-bold text-ink-900">
                          {p.doctor.name} — {date(p.issuedAt)}
                        </p>
                        <p className="text-caption text-ink-500">
                          {[p.doctor.specialty, `${p.items.length} ${p.items.length === 1 ? 'medicine' : 'medicines'}`, p.validUntil ? `valid till ${date(p.validUntil)}` : null].filter(Boolean).join(' · ')}
                        </p>
                        <p className="mt-1 line-clamp-2 text-caption text-ink-400">{p.items.map((i) => i.name).join(', ')}</p>
                        {rxLines.length ? (
                          <p className={cn('mt-1.5 text-caption font-semibold', covers.length === rxLines.length ? 'text-vital-700' : 'text-caution-700')}>
                            Covers {covers.length} of {rxLines.length} prescription {rxLines.length === 1 ? 'medicine' : 'medicines'} in your cart
                          </p>
                        ) : null}
                      </div>
                      <Badge tone="vital">Active</Badge>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2 sm:pl-14">
                      <Button size="sm" variant={on ? 'success' : 'secondary'} onClick={() => chooseRx(p)} aria-pressed={on}>
                        {on ? <Check /> : null}
                        {on ? 'Used for this order' : 'Use for this order'}
                      </Button>
                      <Button size="sm" variant="ghost" className="text-brand-700" onClick={() => void addAll(p)} disabled={busyRx !== null}>
                        {busyRx === p.code ? <Loader2 className="animate-spin" /> : <Plus />}
                        Add its medicines to cart
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Section>

        {lines.length && bill ? <p className="text-center text-caption text-ink-400 lg:hidden">Total payable {rupees(bill.total)}</p> : null}
      </FlowLayout>
    </>
  )
}

/** The file id of an upload on the cart now (a replaced upload is deleted so it doesn't linger). */
const currentUploadId = (): number | null => {
  const { rx } = useCartStore.getState()
  return rx?.source === 'upload' ? rx.fileId : null
}
