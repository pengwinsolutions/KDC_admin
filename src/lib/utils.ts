import { type ClassValue, clsx } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

/* tailwind-merge must know the KDC+ tokens, or `text-body-sm` is mistaken for a
   colour and silently dropped next to `text-ink-700`. */
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['title-xl', 'title-lg', 'title-md', 'title-sm', 'body-lg', 'body', 'body-sm', 'caption', 'micro'],
      radius: ['card', 'tile', 'ctl', 'chip'],
      shadow: ['tile', 'card', 'lift', 'cta'],
    },
  },
})

export const cn = (...inputs: ClassValue[]) => merge(clsx(inputs))
