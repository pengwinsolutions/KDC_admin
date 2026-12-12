import { ApiError } from '@/lib/api/errors'
import type { AddressSuggestion, FoundAddress } from '../geo.types'
import { respond } from './core'

/** Demo places in Hyderabad. Suggestions carry their PIN code, so a place is never looked up. */
const DEMO: FoundAddress[] = [
  { line: '', area: 'Banjara Hills', city: 'Hyderabad', state: 'Telangana', pincode: '500034', lat: 17.4156, lng: 78.4347, formatted: 'Banjara Hills, Hyderabad, Telangana 500034' },
  { line: '', area: 'Jubilee Hills', city: 'Hyderabad', state: 'Telangana', pincode: '500033', lat: 17.4326, lng: 78.4071, formatted: 'Jubilee Hills, Hyderabad, Telangana 500033' },
  { line: '', area: 'Miyapur', city: 'Hyderabad', state: 'Telangana', pincode: '500049', lat: 17.4968, lng: 78.3614, formatted: 'Miyapur, Hyderabad, Telangana 500049' },
  { line: '', area: 'Madhapur', city: 'Hyderabad', state: 'Telangana', pincode: '500081', lat: 17.4483, lng: 78.3915, formatted: 'Madhapur, Hyderabad, Telangana 500081' },
]
const notFound = (what: string) => new ApiError(`No address found for ${what}.`, 404)

export const addressAutofillEnabled = () => Promise.resolve(true)

export const suggestAddresses = (q: string, city: string, _session: string): Promise<AddressSuggestion[]> =>
  respond(() =>
    DEMO.filter((a) => a.area.toLowerCase().includes(q.trim().toLowerCase()))
      .slice(0, 5)
      .map((a) => ({ placeId: null, main: a.area, secondary: `${city || a.city}, ${a.pincode}`, pincode: a.pincode })),
  )

export const getPlace = (_placeId: string, _session: string): Promise<FoundAddress> => respond(() => {
  throw notFound('that place')
})

export const reverseGeocode = (lat: number, lng: number): Promise<FoundAddress> =>
  respond(() => {
    const near = [...DEMO].sort((a, b) => Math.hypot(a.lat - lat, a.lng - lng) - Math.hypot(b.lat - lat, b.lng - lng))[0]
    if (Math.hypot(near.lat - lat, near.lng - lng) > 0.2) throw notFound('that spot')
    return near
  })

export const lookupPincode = (pin: string): Promise<FoundAddress> =>
  respond(() => {
    const a = DEMO.find((d) => d.pincode === pin)
    if (!a) throw notFound(pin)
    return a
  })
