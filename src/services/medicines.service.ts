// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/medicines.service'
import * as mock from './mock/medicines.service'
import * as liveCategories from './live/medicineCategories.service'
import * as mockCategories from './mock/medicineCategories.service'

const impl: typeof mock = LIVE ? live : mock
export const { listMedicines, getMedicine, createMedicine, updateMedicine, setMedicinePhoto, deleteMedicine, saltsFrom } = impl
export type { MedicineInput } from './mock/medicines.service'

const cats: typeof mockCategories = LIVE ? liveCategories : mockCategories
export const { listCategories, createCategory, updateCategory } = cats
export type { CategoryInput } from './mock/medicineCategories.service'
