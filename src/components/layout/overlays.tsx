'use client'
import { useState } from 'react'
import { ImageField } from '@/components/forms/ImageField'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { ApiError, errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { useOverlayStore, type ConfirmOptions, type FieldValue, type FormField, type FormOptions } from '@/store/overlay.store'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
/** 10 digits, optionally +91 / 91 / 0 first, spaces, dashes or brackets anywhere: what the backend's normaliseMobile accepts. */
const PHONE = /^(?:\+?91|0)?\d{10}$/
const phoneDigits = (s: string) => s.replace(/[\s()-]/g, '')

function ConfirmBody({ options, onClose }: { options: ConfirmOptions; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const needsReason = Boolean(options.reason)
  const invalid = reason.trim() ? options.reason?.validate?.(reason.trim()) : undefined

  async function submit() {
    setTouched(true)
    if (needsReason && (!reason.trim() || invalid)) return
    setBusy(true)
    try {
      await options.onConfirm(reason.trim())
      // A confirm opened from inside onConfirm (e.g. "Import again?") replaces this one: leave that open.
      if (useOverlayStore.getState().confirm === options) onClose()
      else setBusy(false)
    } catch {
      setBusy(false) // The action already toasted its error; keep the dialog open to retry.
    }
  }

  return (
    <DialogContent title={options.title} description={options.description} className="max-w-md">
      {options.reason ? (
        <DialogBody>
          <Label htmlFor="confirm-reason">
            {options.reason.label} <span className="text-critical-600">*</span>
          </Label>
          {options.reason.options ? (
            <Select id="confirm-reason" value={reason} onValueChange={setReason} options={options.reason.options} placeholder="Select a reason" invalid={touched && !reason} />
          ) : (
            <Textarea id="confirm-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={options.reason.placeholder} aria-invalid={touched && (!reason.trim() || Boolean(invalid))} />
          )}
          {touched && !reason.trim() ? <p className="mt-1 text-caption text-critical-700">A reason is required.</p> : null}
          {touched && invalid ? <p className="mt-1 text-caption text-critical-700">{invalid}</p> : null}
        </DialogBody>
      ) : null}
      <DialogFooter>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant={options.destructive ? 'destructive' : 'primary'} onClick={submit} disabled={busy}>
          {busy ? 'Working…' : (options.confirmLabel ?? 'Confirm')}
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}

function validateField(f: FormField, value: FieldValue, all: Record<string, FieldValue>): string | undefined {
  const text = typeof value === 'string' ? value.trim() : value
  if (f.required && (text === '' || text === undefined)) return `${f.label} is required.`
  if (text !== '' && text !== undefined) {
    if (f.type === 'email' && !EMAIL.test(String(text))) return 'Enter a valid email address.'
    // A field's own check (e.g. landlines) replaces the default mobile-number check.
    if (f.type === 'tel' && !f.validate && !PHONE.test(phoneDigits(String(text)))) return 'Enter a 10-digit number, e.g. 98765 43210.'
    if (f.type === 'number') {
      const n = Number(text)
      if (Number.isNaN(n)) return 'Enter a number.'
      if (f.min !== undefined && n < f.min) return `Must be at least ${f.min}.`
      if (f.max !== undefined && n > f.max) return `Must be at most ${f.max}.`
    }
  }
  return f.validate?.(value, all)
}

function FormBody({ options, onClose }: { options: FormOptions; onClose: () => void }) {
  const [values, setValues] = useState<Record<string, FieldValue>>(() =>
    Object.fromEntries(options.fields.map((f) => [f.name, options.initial?.[f.name] ?? (f.type === 'switch' ? false : '')])),
  )
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const set = (name: string, v: FieldValue) => {
    setValues((s) => ({ ...s, [name]: v }))
    setErrors((e) => ({ ...e, [name]: undefined }))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const next = Object.fromEntries(options.fields.map((f) => [f.name, validateField(f, values[f.name], values)]))
    setErrors(next)
    if (Object.values(next).some(Boolean)) return
    setBusy(true)
    // A blank optional number field is left out (undefined), not sent as 0.
    const output = Object.fromEntries(options.fields.flatMap((f): [string, FieldValue][] => {
      const v = values[f.name]
      if (f.type === 'number') return typeof v === 'string' && v.trim() === '' ? [] : [[f.name, Number(v)]]
      return [[f.name, typeof v === 'string' ? v.trim() : v]]
    }))
    try {
      await options.onSubmit(output)
      if (useOverlayStore.getState().form === options) onClose()
      else setBusy(false)
    } catch (err) {
      // The server's field messages (a 409/422) show under the fields they are about; the rest stays in the toast.
      if (err instanceof ApiError) {
        const names = new Set(options.fields.map((f) => f.name))
        const inline = Object.fromEntries(Object.entries(err.fields).filter(([k, v]) => names.has(k) && v[0]).map(([k, v]) => [k, v[0]]))
        if (Object.keys(inline).length) setErrors((e) => ({ ...e, ...inline }))
        setServerError(Object.keys(inline).length ? null : errorText(err))
      }
      setBusy(false)
    }
  }

  return (
    <DialogContent title={options.title} description={options.description} className="max-w-xl">
      <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
        <DialogBody>
          <div className="grid grid-cols-1 gap-3 pt-1 pb-2 sm:grid-cols-2">
            {options.fields.map((f) => {
              const id = `field-${f.name}`
              const err = errors[f.name]
              return (
                <div key={f.name} className={cn(f.full && 'sm:col-span-2')}>
                  {f.type === 'switch' ? (
                    <label htmlFor={id} className="flex h-full min-h-14 cursor-pointer items-center justify-between gap-3 rounded-chip px-3 py-2 ring-1 ring-ink-100 ring-inset">
                      <span className="text-body-sm text-ink-700">
                        {f.label}
                        {f.hint ? <span className="mt-0.5 block text-caption text-ink-400">{f.hint}</span> : null}
                      </span>
                      <Switch id={id} checked={Boolean(values[f.name])} onCheckedChange={(v) => set(f.name, v)} />
                    </label>
                  ) : (
                    <>
                      <Label htmlFor={id}>
                        {f.label}
                        {f.required ? <span className="text-critical-600"> *</span> : null}
                      </Label>
                      {f.type === 'image' ? (
                        <ImageField id={id} value={String(values[f.name])} onChange={(v) => set(f.name, v)} />
                      ) : f.type === 'textarea' ? (
                        <Textarea id={id} value={String(values[f.name])} onChange={(e) => set(f.name, e.target.value)} placeholder={f.placeholder} aria-invalid={Boolean(err)} />
                      ) : f.type === 'select' ? (
                        <Select id={id} value={String(values[f.name])} onValueChange={(v) => set(f.name, v)} options={f.options ?? []} placeholder={f.placeholder ?? 'Select'} invalid={Boolean(err)} ariaLabel={f.label} />
                      ) : (
                        <Input id={id} type={f.type === 'number' ? 'number' : (f.type ?? 'text')} step="any" value={String(values[f.name])} onChange={(e) => set(f.name, e.target.value)} placeholder={f.placeholder} aria-invalid={Boolean(err)} className="tnum" />
                      )}
                      {err ? <p className="mt-1 text-caption text-critical-700">{err}</p> : f.hint ? <p className="mt-1 text-caption text-ink-400">{f.hint}</p> : null}
                    </>
                  )}
                </div>
              )
            })}
          </div>
          {serverError ? <p role="alert" className="mb-2 rounded-chip bg-critical-50 px-3 py-2 text-caption text-critical-700">{serverError}</p> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Saving…' : (options.submitLabel ?? 'Save')}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}

/** The single mount point for confirmAction() and openForm(). */
export function GlobalOverlays() {
  const confirm = useOverlayStore((s) => s.confirm)
  const form = useOverlayStore((s) => s.form)
  const closeConfirm = useOverlayStore((s) => s.closeConfirm)
  const closeForm = useOverlayStore((s) => s.closeForm)
  return (
    <>
      <Dialog open={Boolean(confirm)} onOpenChange={(o) => !o && closeConfirm()}>
        {confirm ? <ConfirmBody key={confirm.title} options={confirm} onClose={closeConfirm} /> : null}
      </Dialog>
      <Dialog open={Boolean(form)} onOpenChange={(o) => !o && closeForm()}>
        {form ? <FormBody key={form.title} options={form} onClose={closeForm} /> : null}
      </Dialog>
    </>
  )
}
