// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/geo.service'
import * as mock from './mock/geo.service'

const impl: typeof mock = LIVE ? live : mock
export const { addressAutofillEnabled, suggestAddresses, getPlace, reverseGeocode, lookupPincode } = impl
export * from './geo.types'
