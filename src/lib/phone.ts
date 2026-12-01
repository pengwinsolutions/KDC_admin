/**
 * What a phone field keeps from what was typed or pasted: digits only, a pasted +91 or leading 0
 * dropped, then 10 digits at most. "+91 98765 43210", "098765 43210" and "98765-43210" all give
 * "9876543210".
 */
export function phoneInput(text: string): string {
  let d = text.replace(/\D/g, '')
  if (d.length > 10 && d.startsWith('91')) d = d.slice(2)
  else if (d.length > 10 && d.startsWith('0')) d = d.slice(1)
  return d.slice(0, 10)
}

/**
 * The sign-in box takes an email or a mobile number: while it looks like a number (no letters
 * and no @), it keeps to the phone rule; otherwise it is left as typed.
 */
export function emailOrPhoneInput(text: string): string {
  return /[a-zA-Z@]/.test(text) ? text : phoneInput(text)
}
