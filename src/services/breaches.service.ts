// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/breaches.service'
import * as mock from './mock/breaches.service'

const impl: typeof mock = LIVE ? live : mock
export const { listBreaches, getBreach, createBreach, updateBreach, notifyBreach } = impl
