// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/payments.service'
import * as mock from './mock/payments.service'

const impl: typeof mock = LIVE ? live : mock
export const { listTransactions, getPaymentStats, getTransaction, refundTransaction, reconcileTransaction } = impl
