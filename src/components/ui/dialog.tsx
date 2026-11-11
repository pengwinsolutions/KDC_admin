'use client'
import * as React from 'react'
import { Dialog as P } from 'radix-ui'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

export const Dialog = P.Root
export const DialogTrigger = P.Trigger
export const DialogClose = P.Close

export function DialogContent({ className, children, title, description, ...props }: React.ComponentProps<typeof P.Content> & { title: string; description?: string }) {
  return (
    <P.Portal>
      <P.Overlay className="fixed inset-0 z-50 bg-ink-900/40 animate-fade-in" />
      <P.Content className={cn('fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col rounded-card bg-white shadow-lift animate-pop-in outline-none', className)} {...props}>
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div className="min-w-0">
            <P.Title className="font-display text-title-sm text-ink-900">{title}</P.Title>
            {description ? <P.Description className="mt-0.5 text-body-sm text-ink-500">{description}</P.Description> : <P.Description className="sr-only">{title}</P.Description>}
          </div>
          <P.Close aria-label="Close" className="-mr-1 grid size-8 shrink-0 place-items-center rounded-chip text-ink-400 hover:bg-ink-50 hover:text-ink-700">
            <X className="size-4" />
          </P.Close>
        </div>
        {children}
      </P.Content>
    </P.Portal>
  )
}

export function DialogBody({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('scrollbar-thin min-h-0 flex-1 overflow-y-auto px-5 pb-1', className)} {...props} />
}

export function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-wrap justify-end gap-2 px-5 pt-3 pb-5', className)} {...props} />
}
