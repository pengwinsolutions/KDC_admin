'use client'
import { useEffect } from 'react'
import Link from 'next/link'
import { AlertTriangle, Home, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * What a page shows when it fails while rendering (a route's error.tsx): the shell and
 * navigation stay usable, with a way to try again or go home. The message is shown
 * only in development; production users get a reference to quote instead.
 */
export function RouteError({ error, retry, home, homeLabel }: { error: unknown; retry: () => void; home: string; homeLabel: string }) {
  useEffect(() => {
    console.error(error)
  }, [error])
  const digest = error instanceof Error && 'digest' in error ? String((error as Error & { digest?: string }).digest ?? '') : ''
  const detail = process.env.NODE_ENV !== 'production' && error instanceof Error ? error.message : null
  return (
    <div className="mx-auto mt-10 max-w-md rounded-card bg-white p-6 text-center shadow-tile" role="alert">
      <span className="mx-auto grid size-12 place-items-center rounded-full bg-critical-50 text-critical-600"><AlertTriangle className="size-5" /></span>
      <h1 className="mt-3 font-display text-title-sm text-ink-900">This page ran into a problem</h1>
      <p className="mt-1 text-body-sm text-ink-500">Nothing you saved is lost. Try again; if it keeps happening, tell KDC+ support what you were doing{digest ? ` and quote ${digest}` : ''}.</p>
      {detail ? <p className="mt-3 rounded-chip bg-ink-50 px-3 py-2 text-left font-mono text-caption break-words text-ink-600">{detail}</p> : null}
      <div className="mt-4 flex justify-center gap-2">
        <Button variant="secondary" asChild><Link href={home}><Home />{homeLabel}</Link></Button>
        <Button onClick={() => retry()}><RotateCcw />Try again</Button>
      </div>
    </div>
  )
}
