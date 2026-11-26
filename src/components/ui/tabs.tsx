'use client'
import * as React from 'react'
import { Tabs as P } from 'radix-ui'
import { cn } from '@/lib/utils'

export const Tabs = P.Root
export const TabsContent = (props: React.ComponentProps<typeof P.Content>) => <P.Content {...props} />

export function TabsList({ className, ...props }: React.ComponentProps<typeof P.List>) {
  return <P.List className={cn('scrollbar-thin mb-4 flex w-fit max-w-full gap-1 overflow-x-auto rounded-[14px] bg-ink-50/80 p-1 ring-1 ring-ink-100/70', className)} {...props} />
}

export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof P.Trigger>) {
  return <P.Trigger className={cn('whitespace-nowrap rounded-[10px] px-3.5 py-1.5 text-body-sm font-medium text-ink-500 transition-all hover:text-ink-800 data-[state=active]:bg-white data-[state=active]:font-semibold data-[state=active]:text-brand-700 data-[state=active]:shadow-tile', className)} {...props} />
}
