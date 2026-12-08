/**
 * Partner portal self-service onboarding: KDC+ creates the store and its owner's login; the
 * pharmacy enters its legal, licence, contact and location details here, uploads its documents
 * and submits them for KDC+ to review. Live only (the demo has no Partner portal server).
 */
import { api } from '@/lib/api/http'
import type { PharmacyStatus } from '@/types'
import type { ComplianceSummary } from './compliance'

const BASE = '/pharmacy-portal/onboarding'

export interface OnboardingProfile {
  name: string | null
  legalName: string | null
  licenceNo: string | null
  dlValidUntil: string | null
  gstin: string | null
  pharmacistName: string | null
  pharmacistRegNo: string | null
  phone: string | null
  email: string | null
  addressLine: string | null
  locality: string | null
  city: string | null
  pincode: string | null
  state: string | null
  lat: number | null
  lng: number | null
  coverageKm: number | null
  invoicePrefix: string | null
}

export type OnboardingField = keyof OnboardingProfile

export const CHECKLIST_KEYS = ['business', 'address', 'licence', 'gst', 'pharmacist', 'contact', 'location', 'documents'] as const
export type ChecklistKey = (typeof CHECKLIST_KEYS)[number]

export interface OnboardingView {
  status: PharmacyStatus
  /** KDC+'s last note: what to change, or the approval note. */
  note: string | null
  submittedAt: string | null
  approvedAt: string | null
  profile: OnboardingProfile
  /** KDC+'s commission on this store (read-only here); null: the platform default. */
  commissionPct: number | null
  checklist: { key: ChecklistKey; label: string; done: boolean }[]
  /** The required documents, as on the compliance page. */
  documents: ComplianceSummary['requirements']
  canEdit: boolean
  canSubmit: boolean
}

/** Numbers may arrive as strings (decimal columns): read them as numbers. */
const num = (v: unknown): number | null => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v))

function toView(r: OnboardingView): OnboardingView {
  const p = (r.profile ?? {}) as OnboardingProfile
  return {
    ...r,
    note: r.note ?? null,
    submittedAt: r.submittedAt ?? null,
    approvedAt: r.approvedAt ?? null,
    commissionPct: num(r.commissionPct),
    profile: { ...p, dlValidUntil: p.dlValidUntil ? String(p.dlValidUntil).slice(0, 10) : null, lat: num(p.lat), lng: num(p.lng), coverageKm: num(p.coverageKm) },
    checklist: Array.isArray(r.checklist) ? r.checklist : [],
    documents: Array.isArray(r.documents) ? r.documents : [],
    canEdit: Boolean(r.canEdit),
    canSubmit: Boolean(r.canSubmit),
  }
}

/** GET /pharmacy-portal/onboarding */
export const getOnboarding = () => api.get<OnboardingView>(BASE).then(toView)

/** PUT /pharmacy-portal/onboarding {any of the profile fields}: 409 ONBOARDING_LOCKED once submitted or approved; 422 field errors. */
export const saveOnboarding = (input: Partial<Omit<OnboardingProfile, 'name'>> & { name?: string }) => api.put<OnboardingView>(BASE, input).then(toView)

/** POST /pharmacy-portal/onboarding/submit: onboarding → in_review; 422 {errors: {<field>: [...], documents: [...]}} when something is missing. */
export const submitOnboarding = () => api.post<OnboardingView>(`${BASE}/submit`).then(toView)

/** The statuses that show the onboarding wizard instead of the operational portal. */
export const isOnboarding = (status: string | null | undefined): status is 'onboarding' | 'in_review' => status === 'onboarding' || status === 'in_review'
