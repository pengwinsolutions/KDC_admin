'use client'
import { useMemo } from 'react'
import { Lock } from 'lucide-react'
import { Panel } from '@/components/data/primitives'
import { usePortalPermissions } from './usePortalPermissions'

/**
 * Small shared pieces of the Wave 5 portal screens (returns, finance, GST, KPIs):
 * a permission check over the person's list and a "no access" panel. The server
 * enforces every permission; these only hide what would be refused.
 */

/** `can('returns.approve')`; `ready` is false while an employee's list is loading. */
export function useCan() {
  const permissions = usePortalPermissions()
  return useMemo(() => {
    const set = new Set(permissions ?? [])
    return { ready: permissions !== null, can: (slug: string) => set.has(slug) }
  }, [permissions])
}

export function NoAccess({ what }: { what: string }) {
  return (
    <Panel>
      <div className="flex flex-col items-center gap-2 py-8 text-center">
        <Lock className="size-5 text-ink-300" aria-hidden />
        <p className="max-w-md text-body-sm text-ink-500">Your account can’t see {what}. Ask the store’s owner to give you access.</p>
      </div>
    </Panel>
  )
}

/** A money figure in a definition row: label left, amount right; `sub` indents a component of the line above. */
export function MoneyRow({ label, value, hint, strong, sub, negative }: { label: React.ReactNode; value: React.ReactNode; hint?: React.ReactNode; strong?: boolean; sub?: boolean; negative?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-1.5 ${strong ? 'mt-1 border-t border-ink-100 pt-2.5' : ''}`}>
      <dt className={`min-w-0 ${sub ? 'pl-4 text-caption text-ink-400' : strong ? 'font-semibold text-ink-900' : 'text-body-sm text-ink-600'}`}>
        {label}
        {hint ? <span className="block text-caption font-normal text-ink-400">{hint}</span> : null}
      </dt>
      <dd className={`tnum shrink-0 text-right ${strong ? 'text-body font-semibold text-ink-900' : sub ? 'text-caption text-ink-500' : negative ? 'text-body-sm text-critical-700' : 'text-body-sm text-ink-800'}`}>{value}</dd>
    </div>
  )
}
