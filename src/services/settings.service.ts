// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/settings.service'
import * as mock from './mock/settings.service'

const impl: typeof mock = LIVE ? live : mock
export const { getSettings, updateSettings, listAudit, listAuditActors, resetDemoData } = impl
