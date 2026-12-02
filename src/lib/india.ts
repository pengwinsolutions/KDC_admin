import { nowIso } from './clock'
import { toDateInput } from './format'

/** States and union territories, as they appear on GST registrations (place of supply decides CGST+SGST vs IGST). */
export const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
] as const

export const GSTIN = /^[0-9]{2}[A-Z0-9]{13}$/
/** The full GSTIN structure (state code, PAN, entity, Z, check character): KDC+'s own registration in Settings. */
export const GSTIN_STRICT = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/

/**
 * A certificate expiry (NABL, drug licence) must not be in the past (IST), unless
 * it is the date already on file: editing other details of a lapsed record still saves.
 */
export const notExpired = (onFile?: string) => (v: unknown): string | undefined => {
  const d = String(v ?? '').slice(0, 10)
  if (!d || d === onFile?.slice(0, 10)) return undefined
  return d < toDateInput(nowIso()) ? 'That date has passed: enter the renewed certificate’s expiry.' : undefined
}
