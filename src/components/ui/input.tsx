import * as React from 'react'
import { cn } from '@/lib/utils'

const field =
  'w-full rounded-chip bg-white text-body-sm text-ink-800 ring-1 ring-inset ring-ink-100 outline-none placeholder:text-ink-300 transition-shadow focus:ring-2 focus:ring-brand-500 disabled:bg-ink-50 disabled:text-ink-400 aria-invalid:ring-critical-500'

export function Input({ className, ...props }: React.ComponentProps<'input'>) {
  return <input className={cn(field, 'h-9 px-3', className)} {...props} />
}

export function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return <textarea className={cn(field, 'min-h-20 px-3 py-2', className)} {...props} />
}

export function Label({ className, ...props }: React.ComponentProps<'label'>) {
  return <label className={cn('mb-1 block text-caption font-medium text-ink-600', className)} {...props} />
}
