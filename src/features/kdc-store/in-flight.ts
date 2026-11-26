'use client'
import { useSyncExternalStore } from 'react'

/**
 * One request per key at a time: a second call while the first is running (a double
 * click, Enter pressed twice, two buttons for the same action) gets the same promise
 * instead of sending the request again. Screens read `useInFlight(key)` to disable buttons.
 */
const running = new Map<string, Promise<unknown>>()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function inFlight<T>(key: string, run: () => Promise<T>): Promise<T> {
  const current = running.get(key)
  if (current) return current as Promise<T>
  const p = run().finally(() => {
    running.delete(key)
    emit()
  })
  running.set(key, p)
  emit()
  return p
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** Whether a request for any of these keys is running. */
export function useInFlight(...keys: string[]): boolean {
  return useSyncExternalStore(subscribe, () => keys.some((k) => running.has(k)), () => false)
}
