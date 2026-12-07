// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/patients.service'
import * as mock from './mock/patients.service'

const impl: typeof mock = LIVE ? live : mock
export const {
  listPatients,
  getPatientStats,
  revealPatientContact,
  exportPatients,
  bulkPatients,
  getPatient,
  getPatientTimeline,
  listPatientNotes,
  addPatientNote,
  setPatientNotePinned,
  listPatientDocuments,
  openPatientDocument,
  getPatientActivity,
  createPatient,
  updatePatient,
  changePatientMobile,
  setPatientStatus,
  notifyPatient,
} = impl
export type { PatientInput } from './mock/patients.service'
