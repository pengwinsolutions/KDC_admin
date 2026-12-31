'use client'
import { Fragment } from 'react'
import { Select as P } from 'radix-ui'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Option } from '@/types'

interface SelectProps {
  value: string
  onValueChange: (v: string) => void
  options: Option[]
  placeholder?: string
  className?: string
  ariaLabel?: string
  disabled?: boolean
  invalid?: boolean
  id?: string
}

/** Radix forbids empty item values, so "" (all) is carried by this sentinel. */
const EMPTY = '__all'

export function Select({ value, onValueChange, options, placeholder, className, ariaLabel, disabled, invalid, id }: SelectProps) {
  return (
    <P.Root value={value === '' && options.some((o) => o.value === '') ? EMPTY : value} onValueChange={(v) => onValueChange(v === EMPTY ? '' : v)} disabled={disabled}>
      <P.Trigger
        id={id}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        className={cn('inline-flex h-9 w-full items-center justify-between gap-2 rounded-chip bg-white px-3 text-body-sm text-ink-700 ring-1 ring-inset ring-ink-100 outline-none hover:bg-ink-50 focus:ring-2 focus:ring-brand-500 disabled:opacity-60 aria-invalid:ring-critical-500 data-[placeholder]:text-ink-300', className)}
      >
        <span className="truncate">
          <P.Value placeholder={placeholder} />
        </span>
        <P.Icon>
          <ChevronDown className="size-4 text-ink-300" />
        </P.Icon>
      </P.Trigger>
      <P.Portal>
        <P.Content position="popper" sideOffset={4} className="z-[70] max-h-[300px] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-chip bg-white shadow-lift animate-fade-in">
          <P.Viewport className="scrollbar-thin p-1">
            {options.map((o, i) => (
              <Fragment key={o.value || EMPTY}>
              {o.group && o.group !== options[i - 1]?.group ? <div aria-hidden className="px-3 pt-2 pb-1 text-caption font-semibold text-ink-400">{o.group}</div> : null}
              <P.Item value={o.value === '' ? EMPTY : o.value} className="relative flex cursor-pointer select-none items-center rounded-lg py-1.5 pl-7 pr-3 text-body-sm text-ink-700 outline-none data-[highlighted]:bg-brand-50 data-[highlighted]:text-brand-800">
                <P.ItemIndicator className="absolute left-2">
                  <Check className="size-3.5 text-brand-600" />
                </P.ItemIndicator>
                <P.ItemText>{o.label}</P.ItemText>
              </P.Item>
              </Fragment>
            ))}
          </P.Viewport>
        </P.Content>
      </P.Portal>
    </P.Root>
  )
}
