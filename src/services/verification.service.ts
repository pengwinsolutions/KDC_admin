// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/verification.service'
import * as mock from './mock/verification.service'

const impl: typeof mock = LIVE ? live : mock
export const { outstandingChecks, listQueue, getQueueStats, listDecisions, getApplication, assignReviewer, reviewDocument, reviewQualification, runCouncilCheck, requestDocuments, registerDoctor, listHospitalDoctors, listCouncilOptions, decideApplication } = impl
export type { DecisionInput, DoctorDocumentType, DoctorRegistration, HospitalDoctor } from './mock/verification.service'
