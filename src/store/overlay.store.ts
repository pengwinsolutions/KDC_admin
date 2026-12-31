'use client'
import { create } from 'zustand'
import type { Option } from '@/types'

export interface ConfirmOptions {
  title: string
  description?: string
  confirmLabel?: string
  destructive?: boolean
  /** Asks for a reason before the action can be confirmed. */
  reason?: { label: string; options?: Option[]; placeholder?: string; /** A format rule for the typed value (its message, or undefined when fine). */ validate?: (value: string) => string | undefined }
  onConfirm: (reason: string) => void | Promise<void>
}

export type FieldValue = string | number | boolean

export interface FormField {
  name: string
  label: string
  type?: 'text' | 'email' | 'tel' | 'number' | 'date' | 'time' | 'textarea' | 'select' | 'switch' | 'image'
  required?: boolean
  options?: Option[]
  min?: number
  max?: number
  hint?: string
  placeholder?: string
  full?: boolean
  validate?: (value: FieldValue, all: Record<string, FieldValue>) => string | undefined
}

export interface FormOptions<T = Record<string, FieldValue>> {
  title: string
  description?: string
  fields: FormField[]
  initial?: Partial<Record<string, FieldValue | undefined>>
  submitLabel?: string
  /** Number fields arrive as numbers (a blank optional one is left out) and switches as booleans; everything else as trimmed strings. */
  onSubmit: (values: T) => void | Promise<void>
}

interface OverlayState {
  confirm: ConfirmOptions | null
  form: FormOptions | null
  closeConfirm: () => void
  closeForm: () => void
}

export const useOverlayStore = create<OverlayState>((set) => ({
  confirm: null,
  form: null,
  closeConfirm: () => set({ confirm: null }),
  closeForm: () => set({ form: null }),
}))

/** Opens the app-wide confirmation dialog. */
export const confirmAction = (confirm: ConfirmOptions) => useOverlayStore.setState({ confirm })
/** Opens the app-wide form dialog. */
export const openForm = <T,>(form: FormOptions<T>) => useOverlayStore.setState({ form: form as unknown as FormOptions })
