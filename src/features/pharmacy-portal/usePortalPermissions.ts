'use client'
import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { create } from 'zustand'
import { LIVE } from '@/lib/api/config'
import { onForbidden } from '@/lib/api/http'
import { getMyPermissions } from '@/services/portal/pharmacy'
import { kindOf, useSessionStore, type AdminSession } from '@/store/session.store'
import { ALL_PERMISSIONS, EMPLOYEE_DEFAULTS, normalise, type PharmacyPermission } from './permissions'

/**
 * What the signed-in partner may do in the portal, from GET /pharmacy-portal/me.
 * Owners have everything (no request). An employee's list is fetched when the
 * portal opens and again on navigation and when the tab comes back (at most every
 * REFRESH_MS) and after any 403, so an owner's change shows up without signing in again; the server
 * applies it at once either way.
 */
interface State {
  /** Whose list this is (email + store), so another sign-in never sees it. */
  key: string | null
  permissions: PharmacyPermission[] | null
  fetchedAt: number
}

const usePermissionStore = create<State>(() => ({ key: null, permissions: null, fetchedAt: 0 }))
const REFRESH_MS = 15_000
let inFlight: string | null = null

const keyOf = (s: AdminSession | null) => (kindOf(s) === 'pharmacy' && s ? `${s.email}|${s.pharmacy?.code ?? ''}` : null)

async function refresh(key: string, force = false) {
  const st = usePermissionStore.getState()
  if (inFlight === key || (!force && st.key === key && Date.now() - st.fetchedAt < REFRESH_MS)) return
  inFlight = key
  try {
    const list = await getMyPermissions()
    if (keyOf(useSessionStore.getState().session) !== key) return
    // A server without per-person permissions: the employee defaults (what employees always had).
    usePermissionStore.setState({ key, permissions: list ? normalise(list) : EMPLOYEE_DEFAULTS, fetchedAt: Date.now() })
  } catch {
    // Keep what we had; with nothing yet, show the defaults (the server still refuses anything else).
    if (usePermissionStore.getState().key !== key) usePermissionStore.setState({ key, permissions: EMPLOYEE_DEFAULTS, fetchedAt: Date.now() })
  } finally {
    if (inFlight === key) inFlight = null
  }
}

/** Fetches again now (after the owner changed their own staff, or a 403). */
export const reloadPortalPermissions = () => {
  const key = keyOf(useSessionStore.getState().session)
  if (key) void refresh(key, true)
}

/** Keeps the list current; mounted once, by the portal shell. */
export function useSyncPortalPermissions() {
  const session = useSessionStore((s) => s.session)
  const pathname = usePathname()
  const key = keyOf(session)
  const fetches = LIVE && key !== null && session?.pharmacyRole !== 'owner'
  useEffect(() => {
    if (fetches && key) void refresh(key)
  }, [fetches, key, pathname])
  // A 403 means the list we show may be stale (an owner just took something away): fetch it again.
  useEffect(() => (fetches ? onForbidden(reloadPortalPermissions) : undefined), [fetches])
  useEffect(() => {
    if (!fetches || !key) return
    const again = () => document.visibilityState === 'visible' && void refresh(key)
    window.addEventListener('focus', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      window.removeEventListener('focus', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [fetches, key])
}

/** The signed-in partner's permissions; null while an employee's are loading, or outside the Partner portal. */
export function usePortalPermissions(): readonly PharmacyPermission[] | null {
  const session = useSessionStore((s) => s.session)
  const state = usePermissionStore()
  const key = keyOf(session)
  if (!key) return null
  if (session?.pharmacyRole === 'owner') return ALL_PERMISSIONS
  // The demo has no pharmacy server: staff get the defaults.
  if (!LIVE) return EMPLOYEE_DEFAULTS
  return state.key === key ? state.permissions : null
}
