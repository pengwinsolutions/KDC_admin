'use client'
import { useEffect, useSyncExternalStore } from 'react'
import { LIVE } from '@/lib/api/config'
import { restoreSession } from '@/lib/api/session'
import { useSessionStore } from '@/store/session.store'

/**
 * True once we know whether someone is signed in.
 * Demo: the persisted session has been read from localStorage.
 * Live: the session has been restored from this app's cookie (or found missing).
 */
export function useSessionHydrated() {
  const persisted = useSyncExternalStore(
    (cb) => useSessionStore.persist.onFinishHydration(cb),
    () => useSessionStore.persist.hasHydrated(),
    () => false,
  )
  const restored = useSessionStore((s) => s.restored)
  useEffect(() => {
    if (LIVE && !restored) void restoreSession()
  }, [restored])
  return LIVE ? restored : persisted
}
