import { clearPendingReports } from '@/features/patient-portal/consult/pending-reports'
import { useLabCart } from '@/features/patient-portal/labs/cart'

/** The lab-booking draft (tests, held slot, chosen member and address) is this tab's: the next person to sign in here mustn't see it. */
export function forgetPatientDrafts() {
  useLabCart.setState({ tests: [] })
  clearPendingReports()
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith('kdc-portal-lab-')) sessionStorage.removeItem(k)
  } catch {
    // storage blocked: nothing was kept
  }
}

/** On sign-out: saved medicine carts (keyed by mobile number) and the last checkout name a patient's medicines. */
export function forgetPatientCarts() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('kdc-my-cart:') || k === 'kdc-my-place-key') localStorage.removeItem(k)
  } catch {
    // storage blocked: nothing was kept
  }
}
