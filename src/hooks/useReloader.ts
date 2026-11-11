'use client'
import { useCallback, useState } from 'react'

/** A counter to hand to a list as `reloadSignal`, plus the function that bumps it. */
export function useReloader() {
  const [signal, setSignal] = useState(0)
  const reload = useCallback(() => setSignal((s) => s + 1), [])
  return [signal, reload] as const
}
