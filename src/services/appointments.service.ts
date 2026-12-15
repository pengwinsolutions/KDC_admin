// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/appointments.service'
import * as mock from './mock/appointments.service'

const impl: typeof mock = LIVE ? live : mock
export const { listAppointments, getAppointmentSummary, getAppointment, rescheduleAppointment, cancelAppointment, setAppointmentStatus, getDoctorSlots, listReplacementDoctors, changeAppointmentDoctor } = impl
export type { DoctorSlot, ReplacementDoctor } from "./mock/appointments.service"
