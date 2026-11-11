'use client'
import * as React from 'react'
import { Tabs as P } from 'radix-ui'
import { cn } from '@/lib/utils'

export const Tabs = P.Root
export const TabsContent = (props: React.ComponentProps<typeof P.Content>) => <P.Content {...props} />

export function TabsList({ className, ...props }: React.ComponentProps<typeof P.List>) {
  return <P.List className={cn('scrollbar-thin mb-4 flex gap-1 overflow-x-auto border-b border-ink-100', className)} {...props} />
}

export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof P.Trigger>) {
  return <P.Trigger className={cn('-mb-px whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-body-sm font-medium text-ink-500 transition-colors hover:text-ink-800 data-[state=active]:border-brand-600 data-[state=active]:text-brand-700', className)} {...props} />
}
