// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/medicines.service'
import * as mock from './mock/medicines.service'

const impl: typeof mock = LIVE ? live : mock
export const { listMedicines, createMedicine, updateMedicine, deleteMedicine, setStockBulk } = impl
export type { MedicineInput } from './mock/medicines.service'
