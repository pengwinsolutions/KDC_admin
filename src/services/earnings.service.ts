// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/earnings.service'
import * as mock from './mock/earnings.service'

const impl: typeof mock = LIVE ? live : mock
export const { listDoctorEarnings, getEarningsStats, getEarningLines } = impl
