'use client'
import Link from 'next/link'
import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { create } from 'zustand'
import { LIVE } from '@/lib/api/config'
import { cn } from '@/lib/utils'
import { dayMonth, time, toDateInput } from '@/lib/format'
import { getProfile, storeStateOf, type StoreState, type StoreStatus } from '@/services/portal/settings'
import { useSessionStore } from '@/store/session.store'
import { usePortalPermissions } from '../usePortalPermissions'

/**
 * Whether the store takes orders now (Open / Closed / Paused / Compliance hold), for the
 * header pill and the settings screens. Fetched with settings.view, refreshed on
 * navigation at most every REFRESH_MS; the settings screens push fresh copies after a change.
 */
interface State {
  key: string | null
  status: StoreStatus | null
  active: boolean
  fetchedAt: number
}

const useStatusStore = create<State>(() => ({ key: null, status: null, active: true, fetchedAt: 0 }))
const REFRESH_MS = 60_000
let inFlight = false

async function refresh(key: string, force = false) {
  const st = useStatusStore.getState()
  if (inFlight || (!force && st.key === key && Date.now() - st.fetchedAt < REFRESH_MS)) return
  inFlight = true
  try {
    const p = await getProfile()
    useStatusStore.setState({ key, status: p.storeStatus, active: p.status === 'active', fetchedAt: Date.now() })
  } catch {
    // Keep what we had; the pill simply doesn't show without it.
  } finally {
    inFlight = false
  }
}

/** A settings screen got a fresh status (after a save, pause or resume). */
export function publishStoreStatus(status: StoreStatus, active = true) {
  const key = useStatusStore.getState().key
  useStatusStore.setState({ key, status, active, fetchedAt: Date.now() })
}

/** Fetch again now (after a change that affects it, e.g. a compliance upload). */
export function reloadStoreStatus() {
  const key = useStatusStore.getState().key
  if (key) void refresh(key, true)
}

const keyOf = (email?: string, code?: string) => (email ? `${email}|${code ?? ''}` : null)

/** The status, kept current while the portal is open (needs settings.view). */
export function useStoreStatus() {
  const session = useSessionStore((s) => s.session)
  const permissions = usePortalPermissions()
  const pathname = usePathname()
  const allowed = session?.pharmacyRole === 'owner' || Boolean(permissions?.includes('settings.view'))
  const key = LIVE && allowed ? keyOf(session?.email, session?.pharmacy?.code) : null
  const state = useStatusStore()
  useEffect(() => {
    if (key) void refresh(key)
  }, [key, pathname])
  return key && state.key === key ? { status: state.status, active: state.active } : { status: null, active: true }
}

const todayIst = () => toDateInput(new Date().toISOString())

/** "9:00 AM" today, "Fri 9:00 AM" this week, else "28 Nov, 9:00 AM". */
export function whenText(iso: string) {
  const d = toDateInput(iso)
  if (d === todayIst()) return time(iso)
  const days = (new Date(`${d}T00:00:00+05:30`).getTime() - new Date(`${todayIst()}T00:00:00+05:30`).getTime()) / 86_400_000
  if (days === 1) return `tomorrow ${time(iso)}`
  if (days > 1 && days < 7) return `${new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(iso))} ${time(iso)}`
  return `${dayMonth(iso)}, ${time(iso)}`
}

export const STATE_LABEL: Record<StoreState, string> = { open: 'Open now', closed: 'Closed now', paused: 'Paused', hold: 'Compliance hold', inactive: 'Not active' }

/** The pill's words: "Open now", "Closed · opens 9:00 AM", "Paused until 28 Nov, 6:00 PM", "On compliance hold". */
export function statusText(s: StoreStatus, active = true): { state: StoreState; label: string; detail: string | null } {
  const state = storeStateOf(s, active)
  if (state === 'hold') return { state, label: 'On compliance hold', detail: s.complianceHold?.reason ?? 'Your drug licence has expired.' }
  if (state === 'inactive') return { state, label: 'Not active', detail: 'KDC+ has deactivated the store.' }
  if (state === 'paused') return { state, label: s.pause?.until ? `Paused until ${whenText(s.pause.until)}` : 'Paused', detail: s.pause?.reason ?? null }
  if (state === 'closed') {
    const why = s.holidayToday ? `Holiday${s.holidayToday.reason ? `: ${s.holidayToday.reason}` : ''}` : null
    return { state, label: s.nextOpensAt ? `Closed · opens ${whenText(s.nextOpensAt)}` : 'Closed now', detail: why }
  }
  return { state, label: 'Open now', detail: s.hoursConfigured && s.today?.length ? `Today ${s.today.map((r) => `${r.opens}–${r.closes}`).join(', ')}` : s.hoursConfigured ? null : 'No hours set: always open' }
}

const TONE: Record<StoreState, string> = {
  open: 'bg-vital-50 text-vital-700 ring-vital-200',
  closed: 'bg-ink-50 text-ink-600 ring-ink-100',
  paused: 'bg-caution-50 text-caution-700 ring-caution-200',
  hold: 'bg-critical-50 text-critical-700 ring-critical-200',
  inactive: 'bg-ink-50 text-ink-500 ring-ink-100',
}
const DOT: Record<StoreState, string> = { open: 'bg-vital-600', closed: 'bg-ink-300', paused: 'bg-caution-500', hold: 'bg-critical-600', inactive: 'bg-ink-300' }

export function StatusPill({ status, active = true, className, compact }: { status: StoreStatus; active?: boolean; className?: string; compact?: boolean }) {
  const t = statusText(status, active)
  return (
    <span className={cn('inline-flex h-7 max-w-full items-center gap-1.5 rounded-chip px-2.5 text-caption font-semibold ring-1 ring-inset', TONE[t.state], className)} title={t.detail ?? undefined} role="status">
      <span className={cn('size-2 shrink-0 rounded-full', DOT[t.state], t.state === 'open' && 'animate-pulse')} aria-hidden />
      <span className="truncate">{compact ? STATE_LABEL[t.state] : t.label}</span>
    </span>
  )
}

/** The top bar's pill (beside the bell): opens Store settings. */
export function HeaderStatusPill() {
  const { status, active } = useStoreStatus()
  if (!status) return null
  return (
    <Link href="/pharmacy-portal/settings" className="mr-1 hidden rounded-chip outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:inline-flex" aria-label={`Store status: ${statusText(status, active).label}. Open store settings`}>
      <StatusPill status={status} active={active} compact />
    </Link>
  )
}
