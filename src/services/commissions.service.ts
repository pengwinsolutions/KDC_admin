// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/commissions.service'
import * as mock from './mock/commissions.service'

const impl: typeof mock = LIVE ? live : mock
export const { listRules, createRule, updateRule, deleteRule, listLedger, getCommissionStats } = impl
export type { RuleInput } from './mock/commissions.service'
