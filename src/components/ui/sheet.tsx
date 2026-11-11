'use client'
import * as React from 'react'
import { Dialog as P } from 'radix-ui'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

export const Sheet = P.Root

interface SheetContentProps extends Omit<React.ComponentProps<typeof P.Content>, 'title'> {
  title: React.ReactNode
  description?: React.ReactNode
  side?: 'left' | 'right'
  badge?: React.ReactNode
  footer?: React.ReactNode
}

export function SheetContent({ className, children, title, description, side = 'right', badge, footer, ...props }: SheetContentProps) {
  return (
    <P.Portal>
      <P.Overlay className="fixed inset-0 z-50 bg-ink-900/35 animate-fade-in" />
      <P.Content className={cn('fixed top-0 z-50 flex h-dvh w-full flex-col bg-white shadow-lift outline-none animate-slide-in', side === 'right' ? 'right-0 max-w-[560px]' : 'left-0 max-w-[280px]', className)} {...props}>
        <div className="flex items-start justify-between gap-3 border-b border-ink-50 px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <P.Title className="font-display text-title-sm text-ink-900">{title}</P.Title>
              {badge}
            </div>
            {description ? <P.Description className="tnum mt-0.5 text-caption text-ink-500">{description}</P.Description> : <P.Description className="sr-only">Details</P.Description>}
          </div>
          <P.Close aria-label="Close" className="-mr-1 grid size-8 shrink-0 place-items-center rounded-chip text-ink-400 hover:bg-ink-50 hover:text-ink-700">
            <X className="size-4" />
          </P.Close>
        </div>
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex flex-wrap items-center justify-end gap-2 border-t border-ink-50 px-5 py-3">{footer}</div> : null}
      </P.Content>
    </P.Portal>
  )
}
