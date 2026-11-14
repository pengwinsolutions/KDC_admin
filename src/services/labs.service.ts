// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/labs.service'
import * as mock from './mock/labs.service'

const impl: typeof mock = LIVE ? live : mock
export const { listLabs, createLab, updateLab, deleteLab, getLabStats, listBookings, setBookingStatus, listLabTests, createLabTest, updateLabTest, deleteLabTest } = impl
export type { LabInput, LabTestInput } from './mock/labs.service'
