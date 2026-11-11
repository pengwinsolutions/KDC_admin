'use client'
import { useSyncExternalStore } from 'react'
import { useSessionStore } from '@/store/session.store'

/** True once the persisted session has been read from localStorage. */
export function useSessionHydrated() {
  return useSyncExternalStore(
    (cb) => useSessionStore.persist.onFinishHydration(cb),
    () => useSessionStore.persist.hasHydrated(),
    () => false,
  )
}
