// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/pharmacy.service'
import * as mock from './mock/pharmacy.service'

const impl: typeof mock = LIVE ? live : mock
export const { nextOrderStatus, listOrders, getPharmacyStats, advanceOrder, verifyPrescription, cancelOrder, listPharmacies, createPharmacy, updatePharmacy, deletePharmacy } = impl
export type { PharmacyInput } from './mock/pharmacy.service'
