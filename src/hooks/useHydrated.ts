'use client'
import { usePathname } from 'next/navigation'
import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react'
import { LIVE } from '@/lib/api/config'
import { restoreSession } from '@/lib/api/session'
import { portalOfPath } from '@/lib/portal'
import { useSessionStore } from '@/store/session.store'

/**
 * True once we know whether someone is signed in to the portal of the current page.
 * Demo: the persisted session has been read from localStorage.
 * Live: that portal's session has been restored from its cookie (or found missing).
 * Navigating to another portal's page switches to that portal's session.
 */
export function useSessionHydrated() {
  const pathname = usePathname()
  const portal = useSessionStore((s) => s.portal)
  const persisted = useSyncExternalStore(
    (cb) => useSessionStore.persist.onFinishHydration(cb),
    () => useSessionStore.persist.hasHydrated(),
    () => false,
  )
  const restored = useSessionStore((s) => s.restored)
  const wanted = portalOfPath(pathname)
  useLayoutEffect(() => {
    if (wanted !== useSessionStore.getState().portal) useSessionStore.getState().activate(wanted)
  }, [wanted])
  useEffect(() => {
    if (LIVE && !restored && portal === wanted) void restoreSession(portal)
  }, [restored, portal, wanted])
  return (LIVE ? restored : persisted) && portal === wanted
}
