'use client'
/**
 * "Return or report a problem" on a delivered order (docs/pharmacy-wave5-api.md §1): pick the medicines and how
 * many packs, say what went wrong (photos for damaged / wrong item), review, send. The request carries one
 * Idempotency-Key for the whole visit, so a retry or a double click opens one return.
 */
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Camera, Check, Clock, ImagePlus, Loader2, PackageOpen, PackageX, Send, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { date } from '@/lib/format'
import { cn } from '@/lib/utils'
import { num } from '@/services/portal/patient'
import {
  canRequestReturn,
  deleteUpload,
  getPlacedOrder,
  listOrderReturns,
  MAX_RETURN_PHOTOS,
  requestReturn,
  RETURN_NOTE_MAX,
  RETURN_NOTE_MIN,
  RETURN_REASONS,
  returnableQty,
  returnDeadline,
  uploadReturnPhoto,
  type ReturnReason,
} from '@/services/portal/patient-pharmacy'
import { newIdempotencyKey } from '../checkout'
import { Field, useUnsavedGuard } from '../common'
import { CardSkeleton, EmptyState, FlowLayout, PageHeader, Section, Stepper, SummaryCard, rupees } from '../ui/premium'
import { MedicineThumb, QtyStepper, usePharmacyRules } from './parts'

const STEPS = ['Medicines', 'What happened', 'Review']
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/heic', 'image/webp']

const without = (e: Record<string, string>, k: string) => Object.fromEntries(Object.entries(e).filter(([x]) => x !== k))

interface Photo {
  id: number
  name: string
  preview: string
}

export function ReturnRequestScreen({ code }: { code: string }) {
  const fetcher = useCallback(async () => {
    const [order, returns] = await Promise.all([getPlacedOrder(code), listOrderReturns(code)])
    return { order, returns }
  }, [code])
  const res = useResource(fetcher, code)
  const rules = usePharmacyRules()
  const back = { href: `/my/orders/${encodeURIComponent(code)}`, label: 'Track order' }

  if (res.error)
    return (
      <>
        <PageHeader title="Return or report a problem" subtitle={code} back={back} />
        <EmptyState icon={res.errorStatus === 404 ? <PackageX /> : <AlertTriangle />} title={res.errorStatus === 404 ? 'We couldn’t find this order' : 'We couldn’t load this order'} body={res.error} action={<Button variant="secondary" onClick={res.reload}>Try again</Button>} />
      </>
    )
  if (!res.data || !rules)
    return (
      <>
        <PageHeader title="Return or report a problem" subtitle={code} back={back} />
        <CardSkeleton rows={4} />
      </>
    )

  const { order, returns } = res.data
  const left = returnableQty(order.lines, returns)
  if (!canRequestReturn(order, rules.returnWindowDays) || !left.some((n) => n > 0)) {
    const end = returnDeadline(order, rules.returnWindowDays)
    return (
      <>
        <PageHeader title="Return or report a problem" subtitle={code} back={back} />
        <EmptyState
          icon={<Clock />}
          title={order.status !== 'delivered' ? 'Returns open once the order is delivered' : !left.some((n) => n > 0) ? 'Everything on this order is already in a return' : 'The return window has closed'}
          body={order.status === 'delivered' && end && left.some((n) => n > 0) ? `Returns were accepted until ${date(end.toISOString())}. Our support team can still help.` : 'You can follow your returns on the order page.'}
          action={
            <Button asChild variant="secondary">
              <Link href={back.href}>Back to the order</Link>
            </Button>
          }
        />
      </>
    )
  }
  return <ReturnFlow code={code} lines={order.lines} left={left} back={back} />
}

function ReturnFlow({ code, lines, left, back }: { code: string; lines: { medicineCode: string; name: string; qty: number; unitPrice: number | string; rxRequired?: boolean }[]; left: number[]; back: { href: string; label: string } }) {
  const router = useRouter()
  const rules = usePharmacyRules()
  const [step, setStep] = useState(0)
  const [qty, setQty] = useState<number[]>(() => lines.map(() => 0))
  const [reason, setReason] = useState<ReturnReason | ''>('')
  const [note, setNote] = useState('')
  const [photos, setPhotos] = useState<Photo[]>([])
  const [uploading, setUploading] = useState(0)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [key] = useState(newIdempotencyKey)
  const [done, setDone] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const picked = lines.map((l, i) => ({ l, i, q: qty[i] })).filter((x) => x.q > 0)
  const packs = picked.reduce((t, x) => t + x.q, 0)
  const value = picked.reduce((t, x) => t + num(x.l.unitPrice) * x.q, 0)
  const meta = RETURN_REASONS.find((r) => r.id === reason)
  const needsPhoto = Boolean(meta?.photo)
  const noteRequired = reason === 'other'
  const trimmed = note.trim()
  const types = useMemo(() => (rules?.uploadTypes ?? IMAGE_TYPES).filter((t) => t.startsWith('image/')), [rules])
  const maxMb = rules?.maxUploadMb ?? 10
  useUnsavedGuard(!done && (packs > 0 || Boolean(reason) || Boolean(trimmed) || photos.length > 0))

  const stepOk = (s: number) => {
    const e: Record<string, string> = {}
    if (s >= 0 && !packs) e.lines = 'Choose at least one medicine and how many packs.'
    if (s >= 1) {
      if (!reason) e.reason = 'Choose what went wrong.'
      if (noteRequired && trimmed.length < RETURN_NOTE_MIN) e.note = 'Tell us briefly what went wrong.'
      else if (trimmed && trimmed.length < RETURN_NOTE_MIN) e.note = `Write at least ${RETURN_NOTE_MIN} characters, or leave it empty.`
      if (needsPhoto && !photos.length) e.photos = 'Add a photo of the medicine so the pharmacy can see the problem.'
      if (uploading) e.photos = 'Wait for the photos to finish uploading.'
    }
    setErrors(e)
    return !Object.keys(e).length
  }
  const next = () => {
    if (stepOk(step)) setStep((s) => Math.min(2, s + 1))
  }

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return
    const room = MAX_RETURN_PHOTOS - photos.length - uploading
    const list = Array.from(files).slice(0, Math.max(0, room))
    if (files.length > list.length) toast.message(`Up to ${MAX_RETURN_PHOTOS} photos per return.`)
    for (const file of list) {
      if (file.type && !types.includes(file.type)) {
        toast.error(`${file.name}: choose a photo (JPEG, PNG or HEIC).`)
        continue
      }
      if (file.size > maxMb * 1_048_576) {
        toast.error(`${file.name} is over ${maxMb} MB. Choose a smaller photo.`)
        continue
      }
      setUploading((n) => n + 1)
      try {
        const up = await uploadReturnPhoto(file)
        setPhotos((p) => [...p, { id: up.id, name: up.name || file.name, preview: URL.createObjectURL(file) }])
        setErrors((e) => without(e, 'photos'))
      } catch (e) {
        toast.error(errorText(e))
      } finally {
        setUploading((n) => n - 1)
      }
    }
    if (input.current) input.current.value = ''
  }
  const removePhoto = (p: Photo) => {
    setPhotos((list) => list.filter((x) => x.id !== p.id))
    URL.revokeObjectURL(p.preview)
    void deleteUpload(p.id).catch(() => undefined)
  }

  const submit = async () => {
    if (busy || !stepOk(1) || !reason) return
    setBusy(true)
    try {
      await requestReturn(code, { reason, ...(trimmed ? { note: trimmed } : {}), lines: picked.map((x) => ({ medicineCode: x.l.medicineCode, qty: x.q })), ...(photos.length ? { photoFileIds: photos.map((p) => p.id) } : {}) }, key)
      setDone(true)
      photos.forEach((p) => URL.revokeObjectURL(p.preview))
      toast.success('Return requested', { description: 'The pharmacy will review it. We’ll let you know.' })
      router.replace(`${back.href}#returns`)
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        const f: Record<string, string> = {}
        for (const [k, v] of Object.entries(e.fields)) {
          const m = /^lines\.(\d+)\./.exec(k)
          if (m) f.lines = `${picked[Number(m[1])]?.l.name ?? 'A medicine'}: ${v[0]}`
          else if (k === 'photoFileIds') f.photos = v[0]
          else if (k === 'note') f.note = v[0]
          else if (k === 'reason') f.reason = v[0]
          else f.lines = v[0]
        }
        setErrors(f)
        setStep(f.lines ? 0 : 1)
      }
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const summary = (
    <SummaryCard
      title="Your return"
      rows={
        picked.length
          ? picked.map((x) => ({ label: `${x.l.name} × ${x.q}`, value: rupees(num(x.l.unitPrice) * x.q) }))
          : [{ label: 'No medicines chosen yet', value: '—' }]
      }
      total={value}
      totalLabel="Up to"
      note="The pharmacy checks the packs when they come back; the refund is what it accepts, on a credit note. The delivery fee isn’t refunded."
      action={
        step === 2 ? (
          <Button size="lg" className="w-full shadow-cta" onClick={() => void submit()} disabled={busy} aria-busy={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Send />}
            Send return request
          </Button>
        ) : (
          <Button size="lg" className="w-full shadow-cta" onClick={next}>
            Continue
          </Button>
        )
      }
    />
  )

  return (
    <>
      <PageHeader title="Return or report a problem" subtitle={`Order ${code}`} back={back} />
      <Stepper steps={STEPS} current={step} />
      <FlowLayout
        summary={summary}
        mobileBar={
          <div className="flex items-center gap-3">
            {step > 0 ? (
              <Button variant="secondary" onClick={() => setStep((s) => s - 1)} disabled={busy}>
                Back
              </Button>
            ) : null}
            <span className="tnum min-w-0 flex-1 text-body-sm font-semibold text-ink-800">{packs ? `${packs} ${packs === 1 ? 'pack' : 'packs'} · up to ${rupees(value)}` : 'Choose medicines'}</span>
            {step === 2 ? (
              <Button className="shadow-cta" onClick={() => void submit()} disabled={busy}>
                {busy ? <Loader2 className="animate-spin" /> : <Send />}
                Send
              </Button>
            ) : (
              <Button className="shadow-cta" onClick={next}>
                Continue
              </Button>
            )}
          </div>
        }
      >
        {step === 0 ? (
          <Section title="Which medicines?" description="Choose each medicine with a problem and how many packs to return.">
            <ul className="divide-y divide-ink-50">
              {lines.map((l, i) => {
                const max = left[i]
                const on = qty[i] > 0
                return (
                  <li key={l.medicineCode} className={cn('flex flex-wrap items-center gap-3 py-3', !max && 'opacity-60')}>
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        className="size-4 accent-brand-600"
                        checked={on}
                        disabled={!max}
                        onChange={(e) => setQty((q) => q.map((v, j) => (j === i ? (e.target.checked ? 1 : 0) : v)))}
                        aria-label={`Return ${l.name}`}
                      />
                      <MedicineThumb m={{ name: l.name, photoUrl: null, rxRequired: Boolean(l.rxRequired) }} size="sm" />
                      <span className="min-w-0">
                        <span className="block truncate text-body-sm font-semibold text-ink-900">{l.name}</span>
                        <span className="block text-caption text-ink-400">{max ? `${l.qty} delivered${max < l.qty ? ` · ${max} can still be returned` : ''} · ${rupees(l.unitPrice)} each` : 'Already in a return'}</span>
                      </span>
                    </label>
                    {on ? <QtyStepper value={qty[i]} max={max} label={l.name} size="sm" onChange={(n) => setQty((q) => q.map((v, j) => (j === i ? Math.max(0, Math.min(max, n)) : v)))} /> : null}
                  </li>
                )
              })}
            </ul>
            {errors.lines ? (
              <p className="mt-2 text-caption text-critical-700" role="alert">
                {errors.lines}
              </p>
            ) : null}
          </Section>
        ) : null}

        {step === 1 ? (
          <>
            <Section title="What went wrong?">
              <div role="radiogroup" aria-label="Reason" className="grid gap-2 sm:grid-cols-2">
                {RETURN_REASONS.map((r) => {
                  const on = reason === r.id
                  return (
                    <button
                      key={r.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => {
                        setReason(r.id)
                        setErrors((e) => without(e, 'reason'))
                      }}
                      className={cn('flex items-start gap-3 rounded-tile p-3 text-left ring-1 ring-inset transition-colors focus-visible:outline-2 focus-visible:outline-brand-600', on ? 'bg-brand-50 ring-brand-500' : 'bg-white ring-ink-100 hover:bg-ink-50')}
                    >
                      <span className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ring-1 ring-inset', on ? 'bg-brand-600 text-white ring-brand-600' : 'ring-ink-200')}>{on ? <Check className="size-3" /> : null}</span>
                      <span className="min-w-0">
                        <span className="block text-body-sm font-semibold text-ink-900">{r.label}</span>
                        <span className="block text-caption text-ink-500">{r.hint}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
              {errors.reason ? (
                <p className="mt-2 text-caption text-critical-700" role="alert">
                  {errors.reason}
                </p>
              ) : null}
              <Field id="return-note" label={noteRequired ? 'Tell us what happened' : 'Anything to add? (optional)'} required={noteRequired} error={errors.note} hint={`${trimmed.length}/${RETURN_NOTE_MAX}`} className="mt-5">
                <Textarea id="return-note" rows={3} maxLength={RETURN_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. The strip was crushed and two tablets were broken" aria-invalid={Boolean(errors.note) || undefined} />
              </Field>
            </Section>
            <Section title={needsPhoto ? 'Add photos' : 'Add photos (optional)'} description={`Show the pack, the problem and the label with the batch and expiry. Up to ${MAX_RETURN_PHOTOS} photos.`}>
              <div className="flex flex-wrap gap-3">
                {photos.map((p) => (
                  <figure key={p.id} className="relative size-24 overflow-hidden rounded-tile bg-ink-50 ring-1 ring-inset ring-ink-100">
                    {/* eslint-disable-next-line @next/next/no-img-element -- a local preview (blob: URL) */}
                    <img src={p.preview} alt={p.name} className="size-full object-cover" />
                    <button type="button" onClick={() => removePhoto(p)} className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-ink-900/70 text-white hover:bg-ink-900" aria-label={`Remove ${p.name}`}>
                      <X className="size-3.5" />
                    </button>
                  </figure>
                ))}
                {Array.from({ length: uploading }, (_, i) => (
                  <span key={`u${i}`} className="grid size-24 place-items-center rounded-tile bg-ink-50 ring-1 ring-inset ring-ink-100">
                    <Loader2 className="size-6 animate-spin text-brand-600" aria-label="Uploading" />
                  </span>
                ))}
                {photos.length + uploading < MAX_RETURN_PHOTOS ? (
                  <label className="grid size-24 cursor-pointer place-items-center rounded-tile border-2 border-dashed border-ink-100 bg-ink-50/40 text-center text-caption font-semibold text-brand-700 hover:border-brand-300 hover:bg-brand-50/40 focus-within:outline-2 focus-within:outline-brand-600">
                    <input ref={input} type="file" accept={types.join(',')} multiple capture="environment" className="sr-only" onChange={(e) => void addPhotos(e.target.files)} data-testid="return-photo-input" />
                    <span className="flex flex-col items-center gap-1">
                      {photos.length ? <ImagePlus className="size-6" /> : <Camera className="size-6" />}
                      Add photo
                    </span>
                  </label>
                ) : null}
              </div>
              {errors.photos ? (
                <p className="mt-2 text-caption text-critical-700" role="alert">
                  {errors.photos}
                </p>
              ) : needsPhoto ? (
                <p className="mt-2 text-caption text-ink-400">A photo is needed for {meta?.label.toLowerCase()} medicines.</p>
              ) : null}
            </Section>
          </>
        ) : null}

        {step === 2 ? (
          <Section title="Check and send" description="The pharmacy reviews your request, usually within a day, then arranges to collect the packs.">
            <dl className="space-y-4 text-body-sm">
              <div>
                <dt className="text-caption font-bold tracking-[0.08em] text-ink-400 uppercase">Medicines</dt>
                <dd className="mt-1 space-y-1">
                  {picked.map((x) => (
                    <p key={x.l.medicineCode} className="flex justify-between gap-3 text-ink-800">
                      <span className="min-w-0 truncate">{x.l.name}</span>
                      <span className="tnum shrink-0">
                        {x.q} {x.q === 1 ? 'pack' : 'packs'}
                      </span>
                    </p>
                  ))}
                </dd>
              </div>
              <div>
                <dt className="text-caption font-bold tracking-[0.08em] text-ink-400 uppercase">Reason</dt>
                <dd className="mt-1 text-ink-800">{meta?.label}</dd>
                {trimmed ? <dd className="mt-0.5 text-ink-500">“{trimmed}”</dd> : null}
              </div>
              <div>
                <dt className="text-caption font-bold tracking-[0.08em] text-ink-400 uppercase">Photos</dt>
                <dd className="mt-1 flex flex-wrap gap-2">
                  {photos.length
                    ? photos.map((p) => (
                        // eslint-disable-next-line @next/next/no-img-element -- a local preview (blob: URL)
                        <img key={p.id} src={p.preview} alt={p.name} className="size-14 rounded-tile object-cover ring-1 ring-inset ring-ink-100" />
                      ))
                    : <span className="text-ink-500">None</span>}
                </dd>
              </div>
            </dl>
            <div className="mt-5 flex gap-3 rounded-tile bg-brand-50 p-4 text-brand-800" role="note">
              <PackageOpen className="mt-0.5 size-4 shrink-0" />
              <p className="text-body-sm">Keep the medicines in their packs until the pharmacy collects them. You can withdraw the request until the pharmacy has reviewed it.</p>
            </div>
          </Section>
        ) : null}

        <div className="hidden items-center justify-between gap-3 lg:flex">
          {step > 0 ? (
            <Button variant="secondary" onClick={() => setStep((s) => s - 1)} disabled={busy}>
              Back
            </Button>
          ) : (
            <span />
          )}
        </div>
      </FlowLayout>
    </>
  )
}
