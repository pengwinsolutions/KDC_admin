'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, FileText, Info, Paperclip, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/input'
import { ApiError } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { DEFAULT_UPLOAD_RULES, getUploadRules, type UploadRules } from '@/services/portal/settings'
import { useSessionStore } from '@/store/session.store'
import { usePortalPermissions } from '../usePortalPermissions'

/** `can('settings.edit')`: owners hold everything; null permissions (loading) allow nothing extra. */
export function useCan() {
  const owner = useSessionStore((s) => s.session?.pharmacyRole === 'owner')
  const permissions = usePortalPermissions()
  return useCallback((slug: string) => owner || Boolean(permissions?.includes(slug)), [owner, permissions])
}

/** A 422's field messages, flattened to the first per field (`hours.3.opens` keys are kept). */
export function fieldErrors(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError)) return {}
  return Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [k, v[0] ?? '']))
}

export function FieldError({ children, id }: { children?: React.ReactNode; id?: string }) {
  if (!children) return null
  return (
    <p id={id} className="mt-1 text-caption text-critical-700" role="alert">
      {children}
    </p>
  )
}

/** A coloured callout: info (blue), warn (amber), danger (red). */
export function Callout({ tone = 'info', icon: Icon, title, children, action, className }: { tone?: 'info' | 'warn' | 'danger' | 'success'; icon?: React.ComponentType<{ className?: string }>; title?: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  const T = {
    info: 'bg-brand-50 text-brand-800 ring-brand-100',
    warn: 'bg-caution-50 text-caution-700 ring-caution-200',
    danger: 'bg-critical-50 text-critical-700 ring-critical-200',
    success: 'bg-vital-50 text-vital-700 ring-vital-200',
  }[tone]
  const I = Icon ?? (tone === 'info' ? Info : AlertTriangle)
  return (
    <div className={cn('flex flex-wrap items-start gap-3 rounded-tile px-4 py-3 ring-1 ring-inset sm:flex-nowrap', T, className)} role={tone === 'danger' ? 'alert' : 'status'}>
      <I className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 text-body-sm">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={cn(title && 'mt-0.5', 'opacity-90')}>{children}</div> : null}
      </div>
      {action ? <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
    </div>
  )
}

/** The server's upload rules (size and types), with the defaults until they arrive. */
export function useUploadRules(): UploadRules {
  const [rules, setRules] = useState<UploadRules>(DEFAULT_UPLOAD_RULES)
  useEffect(() => {
    let alive = true
    void getUploadRules().then((r) => alive && setRules(r))
    return () => {
      alive = false
    }
  }, [])
  return rules
}

const TYPE_LABEL: Record<string, string> = { 'application/pdf': 'PDF', 'image/jpeg': 'JPG', 'image/png': 'PNG', 'image/heic': 'HEIC', 'image/webp': 'WEBP' }
export const sizeText = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)

/** Checks a picked file against the rules; the message, or null when it's fine. */
export function fileProblem(file: File, rules: UploadRules): string | null {
  if (file.size > rules.maxMb * 1024 * 1024) return `This file is ${sizeText(file.size)}; the limit is ${rules.maxMb} MB.`
  // HEIC often has no browser type; the server checks the content anyway.
  if (file.type && !rules.types.includes(file.type)) return `This file type isn’t accepted. Use ${rules.types.map((t) => TYPE_LABEL[t] ?? t).join(', ')}.`
  return null
}

/** What the server takes for pharmacy documents (purpose pharmacy_document), within Settings → Uploads. */
export const DOCUMENT_FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png']

/** A PDF / JPG / PNG picker (pharmacy documents) with the server's size limit, the chosen file and a remove button. */
export function FilePicker({ id, label, file, onChange, error, required, hint }: { id: string; label: string; file: File | null; onChange: (f: File | null) => void; error?: string | null; required?: boolean; hint?: string }) {
  const server = useUploadRules()
  const rules = { ...server, types: server.types.filter((t) => DOCUMENT_FILE_TYPES.includes(t)) }
  const ref = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const accept = [...rules.types, ...(rules.types.includes('application/pdf') ? ['.pdf'] : []), ...(rules.types.includes('image/jpeg') ? ['.jpg', '.jpeg'] : []), ...(rules.types.includes('image/png') ? ['.png'] : [])].join(',')
  const pick = (f: File | undefined) => {
    if (ref.current) ref.current.value = ''
    if (!f) return
    const p = fileProblem(f, rules)
    setProblem(p)
    onChange(p ? null : f)
  }
  const shown = problem ?? error ?? null
  return (
    <div>
      <Label htmlFor={id}>
        {label} {required ? <span className="text-critical-600">*</span> : null}
      </Label>
      <input ref={ref} id={id} type="file" accept={accept} className="sr-only" onChange={(e) => pick(e.target.files?.[0])} aria-invalid={Boolean(shown)} aria-describedby={`${id}-help`} />
      {file ? (
        <div className="flex items-center gap-3 rounded-tile bg-ink-50/60 px-3 py-2 ring-1 ring-inset ring-ink-100">
          <FileText className="size-5 shrink-0 text-brand-600" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate text-body-sm font-medium text-ink-800">{file.name}</p>
            <p className="text-caption text-ink-400">{sizeText(file.size)}</p>
          </div>
          <Button variant="ghost" size="icon-sm" aria-label="Remove file" onClick={() => onChange(null)}>
            <X />
          </Button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => ref.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            pick(e.dataTransfer.files?.[0])
          }}
          className={cn('flex w-full flex-col items-center gap-1 rounded-tile border border-dashed px-4 py-5 text-center transition-colors hover:bg-brand-50/50 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none', shown ? 'border-critical-200 bg-critical-50/40' : 'border-ink-200 bg-white')}
        >
          <Paperclip className="size-5 text-ink-300" aria-hidden />
          <span className="text-body-sm font-medium text-brand-700">Choose a file or drop it here</span>
          <span className="text-caption text-ink-400">{rules.types.map((t) => TYPE_LABEL[t] ?? t).join(', ')}, up to {rules.maxMb} MB</span>
        </button>
      )}
      <p id={`${id}-help`} className={cn('mt-1 text-caption', shown ? 'text-critical-700' : 'text-ink-400')} role={shown ? 'alert' : undefined}>
        {shown ?? hint ?? ''}
      </p>
    </div>
  )
}

/** Opens a downloaded file (PDF / image) in a new tab, or saves it when the browser can't show it. */
export async function openFile(load: () => Promise<{ blob: Blob; name: string | null }>, fallbackName: string) {
  const { blob, name } = await load()
  const url = URL.createObjectURL(blob)
  const w = window.open(url, '_blank', 'noopener')
  if (!w) {
    const a = document.createElement('a')
    a.href = url
    a.download = name ?? fallbackName
    a.click()
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Today in India (YYYY-MM-DD). */
export const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

/** A YYYY-MM-DD `days` from `from` (calendar days). */
export const addDays = (from: string, days: number) => {
  const d = new Date(`${from}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
