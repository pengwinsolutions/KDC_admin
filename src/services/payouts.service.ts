// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/payouts.service'
import * as mock from './mock/payouts.service'

const impl: typeof mock = LIVE ? live : mock
export const { listPayouts, listPayoutCycles, getPayoutStats, releasePayout, releasePayouts, markPayoutPaid, markPayoutFailed, holdPayout, runPayoutCycle, getPayoutBankDetails } = impl
