import type { Option } from '@/types'
import { humanize } from './format'

/** ['on_hold'] -> [{ value: 'on_hold', label: 'On hold' }] */
export const opts = (values: readonly string[]): Option[] => values.map((value) => ({ value, label: humanize(value) }))
export const plainOpts = (values: readonly string[]): Option[] => values.map((value) => ({ value, label: value }))
