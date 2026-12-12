/** A type-ahead suggestion (GET /geo/suggest). placeId: look it up when picked; null: only the PIN code is known. */
export interface AddressSuggestion {
  placeId: string | null
  main: string
  secondary: string
  pincode?: string
}

/** An address Google Maps found (GET /geo/place/:placeId, /geo/reverse, /geo/pincode/:pin). */
export interface FoundAddress {
  line: string
  area: string
  city: string
  state: string
  pincode: string
  lat: number
  lng: number
  formatted: string
}
