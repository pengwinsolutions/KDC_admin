'use client'
import * as React from 'react'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from './primitives'

export interface SimpleColumn<T> {
  key: string
  header: string
  cell: (row: T) => React.ReactNode
  align?: 'left' | 'right'
  hideBelow?: 'sm' | 'md' | 'lg'
  className?: string
}

/** hideBelow follows the table's own width (container queries), so it also works inside narrow panels and beside the sidebar. */
const HIDE = { sm: 'hidden @xl:table-cell', md: 'hidden @2xl:table-cell', lg: 'hidden @4xl:table-cell' }

/**
 * A plain table for short lists already in memory (no paging or server search).
 * `href` makes each row open a page (the first cell is the link, for keyboards and screen readers).
 */
export function SimpleTable<T>({ rows, columns, rowKey, loading, error, onRetry, emptyTitle, emptyBody, href, actions, caption, className }: {
  rows: T[] | null
  columns: SimpleColumn<T>[]
  rowKey: (r: T) => string
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  emptyTitle?: string
  emptyBody?: string
  href?: (r: T) => string
  actions?: (r: T) => React.ReactNode
  caption?: string
  className?: string
}) {
  if (error) return <ErrorState message={error} onRetry={onRetry ?? (() => undefined)} />
  if (loading && !rows) {
    return (
      <div className="space-y-2 p-4" aria-busy>
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-8 w-full" />)}
      </div>
    )
  }
  if (!rows?.length) return <EmptyState title={emptyTitle} body={emptyBody} />
  return (
    <div className={cn('@container scrollbar-thin relative min-w-0 overflow-x-auto', className)}>
      <table className="w-full text-body-sm">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead>
          <tr className="border-b border-ink-50 text-left text-caption text-ink-400">
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cn('px-4 py-2 font-medium whitespace-nowrap', c.align === 'right' && 'text-right', c.hideBelow && HIDE[c.hideBelow])}>
                {c.header}
              </th>
            ))}
            {actions ? <th scope="col" className="px-4 py-2"><span className="sr-only">Actions</span></th> : null}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-50">
          {rows.map((r) => (
            <tr key={rowKey(r)} className={cn(href && 'hover:bg-ink-50/50')}>
              {columns.map((c, i) => (
                <td key={c.key} className={cn('px-4 py-2.5 text-ink-700', c.align === 'right' && 'tnum text-right', c.hideBelow && HIDE[c.hideBelow], c.className)}>
                  {href && i === 0 ? (
                    <Link href={href(r)} className="font-medium text-brand-700 hover:underline">
                      {c.cell(r)}
                    </Link>
                  ) : (
                    c.cell(r)
                  )}
                </td>
              ))}
              {actions ? <td className="px-4 py-2 text-right whitespace-nowrap">{actions(r)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
