// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/privacy.service'
import * as mock from './mock/privacy.service'

const impl: typeof mock = LIVE ? live : mock
export const { getChecklist, listIdentityChecks, identityFile, approveIdentity, rejectIdentity, listProcessors, createProcessor, updateProcessor, removeProcessor, listBackups, backUpNow, backupFile, listRetained, openRetained } = impl
