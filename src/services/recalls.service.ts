// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/recalls.service'
import * as mock from './mock/recalls.service'

const impl: typeof mock = LIVE ? live : mock
export const { listRecalls, getRecall, issueRecall, closeRecall } = impl
export * from './recalls.types'
