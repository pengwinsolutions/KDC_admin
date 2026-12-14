// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/doctors.service'
import * as mock from './mock/doctors.service'

const impl: typeof mock = LIVE ? live : mock
export const {
  listDoctors,
  getDoctorStats,
  revealDoctorContact,
  exportDoctors,
  bulkDoctors,
  getDoctor,
  getDoctorPerformance,
  getDoctorFinance,
  getDoctorSchedule,
  saveDoctorSchedule,
  addDoctorTimeOff,
  removeDoctorTimeOff,
  listDoctorReviews,
  getDoctorVerification,
  getDoctorTimeline,
  listDoctorNotes,
  addDoctorNote,
  setDoctorNotePinned,
  listDoctorAppointments,
  updateDoctor,
  setDoctorStatus,
  setDoctorAccountBlocked,
  setDoctorReviewPublished,
  listSpecialtyOptions,
  replaceDoctorQualifications,
} = impl
export type { DoctorUpdate, QualificationInput } from './mock/doctors.service'
