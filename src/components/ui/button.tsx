import * as React from 'react'
import { Slot } from 'radix-ui'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-chip font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-brand-600 text-white shadow-[0_1px_2px_rgba(0,104,200,.3)] hover:bg-brand-700',
        secondary: 'bg-white text-ink-700 ring-1 ring-ink-100 hover:bg-ink-50 ring-inset',
        ghost: 'text-ink-600 hover:bg-ink-50',
        destructive: 'bg-critical-600 text-white hover:bg-critical-700',
        'destructive-soft': 'bg-white text-critical-700 ring-1 ring-inset ring-critical-200 hover:bg-critical-50',
        success: 'bg-vital-600 text-white hover:bg-vital-700',
        gold: 'bg-gold-500 text-ink-900 hover:bg-gold-400',
      },
      size: { sm: 'h-8 px-2.5 text-caption', md: 'h-9 px-3.5 text-body-sm', lg: 'h-11 px-5 text-body', icon: 'size-9', 'icon-sm': 'size-8' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
)

export interface ButtonProps extends React.ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

export function Button({ className, variant, size, asChild, type, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button'
  return <Comp className={cn(buttonVariants({ variant, size }), className)} type={asChild ? undefined : (type ?? 'button')} {...props} />
}
