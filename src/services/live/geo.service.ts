import { api } from '@/lib/api/http'
import type { AddressSuggestion, FoundAddress } from '../geo.types'

/** Address auto-fill (Google Maps via the KDC+ server, /geo/*). 503: not set up or unavailable; 429: too many lookups. */

let autofill: Promise<boolean> | null = null
/** GET /config/public `addressAutofill`, once per page load. Unknown (it failed): true, and the next call asks again; a 503 from /geo still hides the search. */
export const addressAutofillEnabled = (): Promise<boolean> =>
  (autofill ??= api
    .get<{ addressAutofill?: boolean }>('/config/public', { app: 'admin' })
    .then((c) => c?.addressAutofill !== false)
    .catch(() => {
      autofill = null
      return true
    }))

/** GET /geo/suggest: Google Maps type-ahead near the city (up to 5; [] when nothing matches). `session`: one id per search box visit. */
export const suggestAddresses = (q: string, city: string, session: string): Promise<AddressSuggestion[]> =>
  api.get<AddressSuggestion[]>('/geo/suggest', { q: q.trim(), session, ...(city ? { city } : {}) })

/** GET /geo/place/:placeId: the address (and PIN code) of a picked suggestion. */
export const getPlace = (placeId: string, session: string): Promise<FoundAddress> => api.get<FoundAddress>(`/geo/place/${encodeURIComponent(placeId)}`, { session })

/** GET /geo/reverse: the address at a map pin. */
export const reverseGeocode = (lat: number, lng: number): Promise<FoundAddress> => api.get<FoundAddress>('/geo/reverse', { lat: String(lat), lng: String(lng) })

/** GET /geo/pincode/:pin: the area, city, state (and centre) of a PIN code. */
export const lookupPincode = (pin: string): Promise<FoundAddress> => api.get<FoundAddress>(`/geo/pincode/${encodeURIComponent(pin)}`)
