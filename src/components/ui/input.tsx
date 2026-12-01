import * as React from 'react'
import { cn } from '@/lib/utils'
import { phoneInput } from '@/lib/phone'

const field =
  'w-full rounded-chip bg-white text-body-sm text-ink-800 ring-1 ring-inset ring-ink-100 outline-none placeholder:text-ink-300 transition-shadow focus:ring-2 focus:ring-brand-500 disabled:bg-ink-50 disabled:text-ink-400 aria-invalid:ring-critical-500'

/**
 * A phone field (type="tel") keeps to digits only, 10 at most:
 * the value handed to onChange is already cleaned, so every form gets the same rule.
 */
export function Input({ className, type, onChange, maxLength, inputMode, ...props }: React.ComponentProps<'input'>) {
  const tel = type === 'tel'
  const change: React.ChangeEventHandler<HTMLInputElement> | undefined =
    tel && onChange
      ? (e) => {
          const clean = phoneInput(e.target.value)
          if (clean !== e.target.value) e.target.value = clean
          onChange(e)
        }
      : onChange
  return (
    <input
      className={cn(field, 'h-9 px-3', className)}
      type={type}
      inputMode={tel ? 'numeric' : inputMode}
      // A pasted "+91 98765 43210" is longer than the number it holds: the rule above trims it instead.
      maxLength={tel ? undefined : maxLength}
      onChange={change}
      {...props}
    />
  )
}

export function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return <textarea className={cn(field, 'min-h-20 px-3 py-2', className)} {...props} />
}

export function Label({ className, ...props }: React.ComponentProps<'label'>) {
  return <label className={cn('mb-1 block text-caption font-medium text-ink-600', className)} {...props} />
}
