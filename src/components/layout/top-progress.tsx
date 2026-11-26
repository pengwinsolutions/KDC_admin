'use client'
import { useEffect, useState } from 'react'
import { useApiBusy } from '@/lib/api/activity'

/** A request must run this long before the bar shows, so quick (cached) answers never flicker. */
const SHOW_AFTER_MS = 250

/**
 * A slim brand-gradient bar across the top of the page while data loads: it
 * creeps forward while waiting, then fills and fades when everything settles.
 */
export function TopProgress() {
  const busy = useApiBusy()
  const [phase, setPhase] = useState<'idle' | 'loading' | 'done'>('idle')

  useEffect(() => {
    if (busy) {
      const t = setTimeout(() => setPhase('loading'), SHOW_AFTER_MS)
      return () => clearTimeout(t)
    }
    const t = setTimeout(() => setPhase((p) => (p === 'loading' ? 'done' : p)), 0)
    return () => clearTimeout(t)
  }, [busy])

  useEffect(() => {
    if (phase !== 'done') return
    const t = setTimeout(() => setPhase('idle'), 450)
    return () => clearTimeout(t)
  }, [phase])

  if (phase === 'idle') return null
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px] overflow-hidden print:hidden">
      <div
        className={
          phase === 'loading'
            ? 'h-full w-[85%] origin-left animate-top-progress bg-gradient-to-r from-brand-400 via-brand-600 to-brand-400 shadow-[0_0_10px_rgba(0,104,200,0.55)]'
            : 'h-full w-full bg-gradient-to-r from-brand-400 via-brand-600 to-brand-400 opacity-0 transition-[opacity] delay-150 duration-300'
        }
      />
    </div>
  )
}
