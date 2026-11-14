// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/auth.service'
import * as mock from './mock/auth.service'

const impl: typeof mock = LIVE ? live : mock
export const { login } = impl
