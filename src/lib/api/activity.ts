'use client'
/**
 * How many API requests are running, for the top progress bar, and a small
 * in-memory copy of recent reads so a screen opened again shows its last data at
 * once while the fresh copy loads (stale-while-revalidate).
 *
 * The read copy is per browser tab, never persisted, and dropped on sign-out,
 * portal switch and after any change this tab makes (a POST, PUT, PATCH or DELETE),
 * so an edit form never starts from data older than the admin's own last save.
 */
import { useSyncExternalStore } from 'react'

let inFlight = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function requestStarted() {
  inFlight += 1
  emit()
}

export function requestEnded() {
  inFlight = Math.max(0, inFlight - 1)
  emit()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** True while any API request is running. */
export function useApiBusy(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => inFlight > 0,
    () => false,
  )
}

// ---- Recent reads -------------------------------------------------------

/** Per fetcher function, its last few answers by key. */
let reads = new WeakMap<object, Map<string, unknown>>()
const PER_FETCHER = 12

export function cachedRead<T>(fetcher: object, key: string): T | undefined {
  return reads.get(fetcher)?.get(key) as T | undefined
}

export function rememberRead(fetcher: object, key: string, data: unknown) {
  let byKey = reads.get(fetcher)
  if (!byKey) reads.set(fetcher, (byKey = new Map()))
  byKey.delete(key)
  byKey.set(key, data)
  if (byKey.size > PER_FETCHER) byKey.delete(byKey.keys().next().value as string)
}

/** Forgets every remembered read (sign-out, a change saved). */
export function forgetReads() {
  reads = new WeakMap()
}
