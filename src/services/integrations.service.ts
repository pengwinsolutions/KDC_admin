// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/integrations.service'
import * as mock from './mock/integrations.service'

const impl: typeof mock = LIVE ? live : mock
export const { listIntegrations, updateIntegration, testIntegration, listFeatureFlags, setFeatureFlag } = impl
