// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/consultations.service'
import * as mock from './mock/consultations.service'

const impl: typeof mock = LIVE ? live : mock
export const { listLiveConsultations, listConsultationHistory, getConsultationStats, tickLiveConsultations, flagConsultation, clearFlag, endConsultation, getPrescription } = impl
