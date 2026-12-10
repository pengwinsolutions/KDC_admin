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
/** The full GSTIN structure: state code 01–38, PAN, entity number, Z, check character. For KDC+'s own, partners' and suppliers' GSTINs. */
export const GSTIN_STRICT = /^(?:0[1-9]|[12]\d|3[0-8])[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
export const GSTIN_INVALID = 'Not a valid GSTIN: a 2-digit state code (01–38), the 10-character PAN, the entity number, Z and a check character.'

/**
 * A certificate expiry (NABL, drug licence) must not be in the past (IST), unless
 * it is the date already on file: editing other details of a lapsed record still saves.
 */
export const notExpired = (onFile?: string) => (v: unknown): string | undefined => {
  const d = String(v ?? '').slice(0, 10)
  if (!d || d === onFile?.slice(0, 10)) return undefined
  return d < toDateInput(nowIso()) ? 'That date has passed: enter the renewed certificate’s expiry.' : undefined
}
