'use client'
import * as React from 'react'
import { Checkbox as P } from 'radix-ui'
import { Check, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Checkbox({ className, checked, ...props }: React.ComponentProps<typeof P.Root>) {
  return (
    <P.Root checked={checked} className={cn('grid size-[18px] shrink-0 place-items-center rounded-[6px] bg-white ring-1 ring-inset ring-ink-200 data-[state=checked]:bg-brand-600 data-[state=checked]:ring-brand-600 data-[state=indeterminate]:bg-brand-600 data-[state=indeterminate]:ring-brand-600 disabled:opacity-40', className)} {...props}>
      <P.Indicator className="text-white">{checked === 'indeterminate' ? <Minus className="size-3" /> : <Check className="size-3" strokeWidth={3} />}</P.Indicator>
    </P.Root>
  )
}
