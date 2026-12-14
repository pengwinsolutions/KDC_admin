// Live (KDC+ backend) or demo data: see src/lib/api/config.ts.
import { LIVE } from '@/lib/api/config'
import * as live from './live/pharmacy.service'
import * as mock from './mock/pharmacy.service'

const impl: typeof mock = LIVE ? live : mock
export const { nextOrderStatus, listOrders, getPharmacyStats, advanceOrder, verifyPrescription, cancelOrder, listPharmacies, getPharmacy, createPharmacy, updatePharmacy, listPharmacyStaff, invitePharmacyStaff, createPharmacyLogin, resetPharmacyLogin, resendPharmacyInvite, revokePharmacyInvite, setPharmacyStaffBlocked, setPharmacyStaffPermissions, setPharmacyStaffAccess, updatePharmacyStaffProfile, signOutPharmacyStaff, assignOrder, getOrder, revealOrderPatientContact, listPartnerInventory, listPartnerMovements, onboardPharmacy, approveOnboarding, requestOnboardingChanges } = impl
export type { PharmacyInput, PartnerPharmacy, PartnerWave3, OnboardInput, OnboardResult } from './mock/pharmacy.service'
// Wave 2 (live only; the demo has no delivery codes, prescriber records or proofs).
export { adminMarkNotCollected, adminRecordFailedDelivery, adminReturnToStore, opsOf, orderProofFile, orderPrescriptionFile, listAdminOrderChanges, rejectPrescription, resetDeliveryCode, updateOrderPrescriber, type AdminPharmacyOrder } from './live/pharmacy.service'
