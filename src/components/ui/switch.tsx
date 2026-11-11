'use client'
import * as React from 'react'
import { Switch as P } from 'radix-ui'
import { cn } from '@/lib/utils'

export function Switch({ className, ...props }: React.ComponentProps<typeof P.Root>) {
  return (
    <P.Root className={cn('relative inline-flex h-5 w-9 shrink-0 items-center rounded-chip bg-ink-200 transition-colors data-[state=checked]:bg-brand-600 disabled:opacity-50', className)} {...props}>
      <P.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[18px]" />
    </P.Root>
  )
}
