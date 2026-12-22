// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/membership.service'
import * as mock from './mock/membership.service'

const impl: typeof mock = LIVE ? live : mock
export const { listMembers, getMembershipStats, grantMember, extendMember, cancelMember, setAutoRenew, getPlans, createPlan, updatePlan, deletePlan, updatePlanConfig, effectiveRate, planRate, MAX_DISCOUNT } = impl
export type { PlanInput } from './mock/membership.service'
