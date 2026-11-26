'use client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { ArrowLeft, Loader2, SearchX, Smartphone } from 'lucide-react'
import { toast } from 'sonner'
import { StatusBadge, type Tone } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { errorText } from '@/lib/api/errors'
import { saveBlob } from '@/lib/api/http'
import { date, initials, time } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useSessionStore } from '@/store/session.store'
import type { AppointmentView } from '@/services/portal/patient'
import { getUnreadCount } from '@/services/portal/patient-account'

/** Booking and paying stay in the app; the web portal says so where it matters. */
export function AppNotice({ children = 'Book and pay in the KDC+ app.' }: { children?: React.ReactNode }) {
  return (
    <p className="mb-4 flex items-start gap-2 rounded-chip bg-brand-50 px-3 py-2 text-caption text-brand-800" role="note">
      <Smartphone className="mt-px size-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  )
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="mb-3 inline-flex items-center gap-1 text-caption font-medium text-brand-700 hover:underline print:hidden">
      <ArrowLeft className="size-3.5" aria-hidden />
      {children}
    </Link>
  )
}

/** What a missing page or record shows: plain words and the way back (portal 404s, detail pages answering 404). */
export function NotFoundView({ title = 'We couldn’t find that page', body = 'It may have been moved, or the link is incomplete.', back = { href: '/my', label: 'Back to Overview' } }: { title?: string; body?: string; back?: { href: string; label: string } }) {
  return (
    <div className="flex flex-col items-center rounded-card bg-white px-6 py-12 text-center shadow-tile" role="status">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
        <SearchX className="size-7" aria-hidden />
      </span>
      <h1 className="mt-4 font-display text-title-sm font-bold text-ink-900">{title}</h1>
      <p className="mt-1 max-w-md text-body-sm text-ink-500">{body}</p>
      <Button asChild className="mt-5">
        <Link href={back.href}>
          <ArrowLeft />
          {back.label}
        </Link>
      </Button>
    </div>
  )
}

export function DetailSkeleton() {
  return (
    <div className="space-y-3" aria-busy>
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-48 w-full" />
    </div>
  )
}

/** A file from the backend, saved by the browser. */
export async function download(fetchFile: () => Promise<{ blob: Blob; name: string | null }>, fallbackName: string) {
  try {
    const { blob, name } = await fetchFile()
    saveBlob(blob, name ?? fallbackName)
  } catch (e) {
    toast.error(errorText(e))
  }
}

const APPT: Record<string, { label: string; tone: Tone }> = {
  requested: { label: 'Confirmed', tone: 'success' },
  confirmed: { label: 'Confirmed', tone: 'success' },
  waiting: { label: 'In progress', tone: 'info' },
  in_progress: { label: 'In progress', tone: 'info' },
  completed: { label: 'Completed', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  no_show: { label: 'Missed', tone: 'neutral' },
}

export function AppointmentBadge({ status }: { status: string }) {
  const s = APPT[status]
  return s ? <StatusBadge label={s.label} tone={s.tone} /> : <StatusBadge status={status} />
}

export const apptWhen = (a: Pick<AppointmentView, 'startsAt'>) => `${date(a.startsAt)}, ${time(a.startsAt)}`
export const modeLabel = (m: string) => (m === 'video' ? 'Video consultation' : m === 'audio' ? 'Audio consultation' : m === 'clinic' ? 'Clinic visit' : m)
export const relationLabel = (m: AppointmentView['member']) => (!m ? '' : m.relation === 'self' ? `${m.name} (you)` : `${m.name} (${m.relation.charAt(0).toUpperCase()}${m.relation.slice(1)})`)

/* ================================================================ account area helpers */

/**
 * Where something the server names (a notification, a timeline event) opens in the portal.
 * One map so every page links the same way.
 */
export function portalHref(type: string | undefined | null, code: string | null | undefined): string | null {
  const c = code ? encodeURIComponent(code) : null
  switch (type) {
    case 'appointment':
    case 'consultation':
    case 'followup':
      return c ? `/my/appointments/${c}` : '/my/appointments'
    case 'prescription':
      return c ? `/my/prescriptions/${c}` : '/my/prescriptions'
    case 'lab_report':
    case 'report':
      return c && !/^\d+$/.test(code!) ? `/my/reports/${c}` : '/my/records?tab=documents'
    case 'lab_booking':
    case 'lab':
      return c ? `/my/lab-tests/bookings/${c}` : '/my/lab-tests'
    case 'order':
    case 'pharmacy':
      return c ? `/my/orders/${c}` : '/my/orders'
    case 'payment':
      return '/my/payments'
    case 'membership':
      return '/my/subscription'
    case 'support_ticket':
      return c ? `/my/help/tickets/${c}` : '/my/help'
    case 'waiting_room':
      return c ? `/my/appointments/${c}/call` : '/my/appointments'
    default:
      return null
  }
}

const LEAVE_QUESTION = 'You have unsaved changes. Leave this page and lose them?'

/**
 * Warns before unsaved changes are lost: closing or reloading the tab, any in-app link
 * (sidebar, header, back links) and the browser's back button all ask first.
 */
export function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    // Links: caught before Next's <Link> sees the click (a prevented click doesn't navigate).
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return
      const to = new URL(a.href, window.location.href)
      if (to.origin !== window.location.origin) return
      if (to.pathname === window.location.pathname && to.search === window.location.search) return
      if (!window.confirm(LEAVE_QUESTION)) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    // Back button: an extra entry for this same page, so "back" lands here first and can ask.
    let leaving = false
    const arm = () => window.history.pushState({ ...(window.history.state ?? {}), kdcUnsavedGuard: true }, '', window.location.href)
    if (!window.history.state?.kdcUnsavedGuard) arm()
    const pop = () => {
      if (leaving) return
      if (window.confirm(LEAVE_QUESTION)) {
        leaving = true
        window.history.back()
      } else arm()
    }
    window.addEventListener('beforeunload', warn)
    document.addEventListener('click', click, true)
    window.addEventListener('popstate', pop)
    return () => {
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('click', click, true)
      window.removeEventListener('popstate', pop)
    }
  }, [dirty])
}

/** Asks before leaving with unsaved changes some other way (switching tabs). */
export const leaveOk = (dirty: boolean) => !dirty || window.confirm(LEAVE_QUESTION)

const UNREAD_POLL_MS = 30_000
/**
 * The unread notifications count (GET /me/notifications/unread-count), refreshed every
 * 30 seconds while the tab is visible and again when it becomes visible. Null until known.
 */
export function useUnreadCount() {
  const [count, setCount] = useState<number | null>(null)
  useEffect(() => {
    let alive = true
    const load = () => {
      if (document.visibilityState !== 'visible') return
      getUnreadCount().then(
        (n) => alive && setCount(n),
        () => undefined,
      )
    }
    load()
    const timer = window.setInterval(load, UNREAD_POLL_MS)
    document.addEventListener('visibilitychange', load)
    return () => {
      alive = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
    }
  }, [])
  return count
}

/** Asks before a dirty form (in a dialog) is thrown away. */
export const discardOk = (dirty: boolean) => !dirty || window.confirm('Discard your changes?')

/**
 * Patients who haven't finished profile setup (name, date of birth, gender, consent) go
 * there first, as in the app. Wraps every portal page (layout).
 */
export function ProfileGate({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const incomplete = useSessionStore((s) => s.session?.kind === 'patient' && s.session.profileCompleted === false)
  // The policies the setup asks consent to stay readable during it.
  const onWelcome = pathname === '/my/welcome' || pathname.startsWith('/my/legal/')
  useEffect(() => {
    if (incomplete && !onWelcome) router.replace(`/my/welcome?next=${encodeURIComponent(pathname)}`)
  }, [incomplete, onWelcome, pathname, router])
  if (incomplete && !onWelcome) return <DetailSkeleton />
  // The skip link's target (layout): focusable so the jump moves keyboard focus here.
  return (
    <div id="content" tabIndex={-1} className="outline-none">
      {children}
    </div>
  )
}

/** "Skip to content": the first stop for keyboard users, past the portal's navigation. */
export function SkipLink() {
  return (
    <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-chip focus:bg-white focus:px-3 focus:py-2 focus:text-body-sm focus:font-semibold focus:text-brand-700 focus:shadow-card focus:outline-2 focus:outline-brand-600">
      Skip to content
    </a>
  )
}

/** A labelled form field with its hint or error (linked for screen readers). */
export function Field({ id, label, required, hint, error, children, className }: { id: string; label: string; required?: boolean; hint?: React.ReactNode; error?: string | null; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-body-sm font-medium text-ink-700">
        {label}
        {required ? <span className="text-critical-600"> *</span> : null}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-caption text-critical-700" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1 text-caption text-ink-400">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

/** One choice from a few (blood group, relation, gender): pill buttons, keyboard friendly. */
export function ChoiceChips({ options, value, onChange, label, allowClear, invalid }: { options: { value: string; label: string }[]; value: string; onChange: (v: string) => void; label: string; allowClear?: boolean; invalid?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} aria-invalid={invalid || undefined} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(on && allowClear ? '' : o.value)}
            className={cn(
              'h-9 min-w-12 rounded-chip px-3 text-body-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-600',
              on ? 'bg-brand-600 text-white shadow-cta' : 'bg-white text-ink-700 ring-1 ring-inset ring-ink-100 hover:bg-ink-50',
              invalid && !value && 'ring-critical-300',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** A member's chip label: "You", else the first name, or the full name when two members share it. */
export function memberChipLabel(m: { name: string; isSelf: boolean }, all: { name: string; isSelf: boolean }[]) {
  if (m.isSelf) return 'You'
  const first = (n: string) => n.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
  return all.some((o) => o !== m && !o.isSelf && first(o.name) === first(m.name)) ? m.name : m.name.split(' ')[0]
}

/** Whose records: "You" and each family member, as chips. */
export function MemberSwitcher({ members, value, onChange }: { members: { id: number; name: string; isSelf: boolean }[]; value: number | null; onChange: (id: number) => void }) {
  return (
    <div role="tablist" aria-label="Family member" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
      {members.map((m) => {
        const on = m.id === value
        return (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(m.id)}
            className={cn('flex shrink-0 items-center gap-2 rounded-full py-1.5 pr-3.5 pl-1.5 text-body-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-600', on ? 'bg-brand-600 text-white shadow-cta' : 'bg-white text-ink-700 shadow-tile hover:bg-ink-50')}
          >
            <span className={cn('grid size-7 place-items-center rounded-full text-caption font-bold', on ? 'bg-white/20 text-white' : 'bg-brand-50 text-brand-700')} aria-hidden>
              {initials(m.name) || '•'}
            </span>
            {memberChipLabel(m, members)}
          </button>
        )
      })}
    </div>
  )
}

/** "Are you sure?" with the destructive action busy while it runs. */
export function ConfirmDialog({ open, onOpenChange, title, body, confirmLabel, cancelLabel = 'Cancel', onConfirm, destructive = true }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; body?: React.ReactNode; confirmLabel: string; cancelLabel?: string; onConfirm: () => Promise<unknown> | void; destructive?: boolean }) {
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      await onConfirm()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent title={title}>
        {body ? <DialogBody className="text-body-sm text-ink-600">{body}</DialogBody> : null}
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={destructive ? 'destructive' : 'primary'} onClick={() => void run()} disabled={busy} aria-busy={busy}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The greeting the app shows, by the IST clock. */
export function greeting(now = new Date()) {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }).format(now))
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/** A KDC+ code (KDC-AP-…, KDC-DX-…, KDC-PH-…, KDC-MB-…) → its page in the portal. */
export function codeHref(code: string | null | undefined): string | null {
  if (!code) return null
  const kind = code.slice(4, 6)
  const type = kind === 'AP' ? 'appointment' : kind === 'DX' ? 'lab_booking' : kind === 'PH' ? 'order' : kind === 'MB' ? 'membership' : kind === 'RX' ? 'prescription' : null
  return portalHref(type, code)
}
