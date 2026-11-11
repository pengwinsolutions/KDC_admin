'use client'
import * as React from 'react'
import { DropdownMenu as P } from 'radix-ui'
import { cn } from '@/lib/utils'

export const DropdownMenu = (props: React.ComponentProps<typeof P.Root>) => <P.Root modal={false} {...props} />
export const DropdownMenuTrigger = P.Trigger

export function DropdownMenuContent({ className, align = 'end', sideOffset = 4, ...props }: React.ComponentProps<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content align={align} sideOffset={sideOffset} className={cn('z-[60] min-w-44 rounded-chip bg-white p-1 shadow-lift animate-fade-in', className)} {...props} />
    </P.Portal>
  )
}

export function DropdownMenuItem({ className, destructive, ...props }: React.ComponentProps<typeof P.Item> & { destructive?: boolean }) {
  return <P.Item className={cn('flex cursor-pointer select-none items-center gap-2 rounded-lg px-2.5 py-1.5 text-body-sm outline-none [&_svg]:size-4', destructive ? 'text-critical-700 data-[highlighted]:bg-critical-50' : 'text-ink-700 data-[highlighted]:bg-brand-50 data-[highlighted]:text-brand-800', className)} {...props} />
}

export const DropdownMenuLabel = ({ className, ...props }: React.ComponentProps<typeof P.Label>) => <P.Label className={cn('px-2.5 py-1.5 text-caption text-ink-400', className)} {...props} />
export const DropdownMenuSeparator = () => <P.Separator className="my-1 h-px bg-ink-50" />
