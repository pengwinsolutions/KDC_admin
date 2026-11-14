// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/doctors.service'
import * as mock from './mock/doctors.service'

const impl: typeof mock = LIVE ? live : mock
export const { listDoctors, getDoctor, getDoctorActivity, updateDoctor, setDoctorStatus } = impl
export type { DoctorUpdate } from './mock/doctors.service'
