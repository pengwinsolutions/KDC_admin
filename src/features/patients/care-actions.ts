import { act } from '@/lib/task'
import { confirmAction, openForm } from '@/store/overlay.store'
import {
  addPatientAddress,
  addPatientMember,
  removePatientAddress,
  removePatientMember,
  setPatientDefaultAddress,
  updatePatientAddress,
  updatePatientMedical,
  updatePatientMember,
} from '@/services/patients.service'
import { isMinor } from '@/services/portal/patient-account'
import type { PatientAddress, PatientDetail, PatientMedical, PatientMemberInput } from '@/types'

/**
 * Support's edits to a patient's family, medical details and addresses (e.g. on a call): the same
 * rules as the patient app, checked again by the server, and recorded in the patient's activity.
 */
const RELATIONS = ['spouse', 'son', 'daughter', 'mother', 'father', 'other'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }))
const GENDERS = [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }, { value: 'other', label: 'Other' }]
const BLOOD = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((v) => ({ value: v, label: v }))
const LABELS = [{ value: 'home', label: 'Home' }, { value: 'office', label: 'Office' }, { value: 'other', label: 'Other' }]
const today = () => new Date().toISOString().slice(0, 10)
const list = (v: unknown) => String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean)
/** Optional here: the server asks for it (an error under this field) when a child's record has no consent yet. */
const GUARDIAN = { name: 'guardian', label: 'Guardian’s consent', type: 'select' as const, full: true, options: [{ value: 'yes', label: 'Yes, their parent or legal guardian consents' }], placeholder: 'Not recorded', hint: 'Only for someone under 18, once their parent or guardian has agreed to KDC+ storing their health information.' }
type MemberValues = { relation?: string; name: string; dob: string; gender: string; guardian: string }
const memberInput = ({ guardian, ...v }: MemberValues): PatientMemberInput => ({ ...v, ...(guardian && isMinor(v.dob) ? { guardianConsent: true } : {}) })
const PIN = (v: unknown) => (/^[1-9]\d{5}$/.test(String(v)) ? undefined : 'A 6-digit PIN code.')
const PHONE = (v: unknown) => (/^[6-9]\d{9}$/.test(String(v).replace(/\D/g, '').slice(-10)) ? undefined : 'A 10-digit mobile number.')

export const addMember = (p: PatientDetail, done: () => void) =>
  openForm<MemberValues>({
    title: `Add a family member · ${p.name}`,
    description: 'They can then be booked for consultations, lab tests and medicines from this account.',
    fields: [
      { name: 'relation', label: 'Relation', type: 'select', required: true, options: RELATIONS },
      { name: 'name', label: 'Full name', required: true, validate: (v) => (String(v).length < 2 ? 'At least 2 letters.' : undefined) },
      { name: 'dob', label: 'Date of birth', type: 'date', required: true, validate: (v) => (String(v) > today() ? 'Not in the future.' : undefined) },
      { name: 'gender', label: 'Gender', type: 'select', required: true, options: GENDERS },
      GUARDIAN,
    ],
    submitLabel: 'Add member',
    onSubmit: async (v) => {
      await act(() => addPatientMember(p.id, memberInput(v)), 'Family member added')
      done()
    },
  })

export const editMember = (p: PatientDetail, m: PatientMedical, done: () => void) =>
  openForm<MemberValues>({
    title: `Edit ${m.name}`,
    fields: [
      ...(m.isSelf ? [] : [{ name: 'relation', label: 'Relation', type: 'select' as const, required: true, options: RELATIONS }]),
      { name: 'name', label: 'Full name', required: true, validate: (v) => (String(v).length < 2 ? 'At least 2 letters.' : undefined) },
      { name: 'dob', label: 'Date of birth', type: 'date', required: true, validate: (v) => (String(v) > today() ? 'Not in the future.' : undefined) },
      { name: 'gender', label: 'Gender', type: 'select', required: true, options: GENDERS },
      ...(m.isSelf ? [] : [GUARDIAN]),
    ],
    initial: { relation: m.relation.toLowerCase(), name: m.name, dob: m.dob ?? '', gender: m.gender.toLowerCase() },
    submitLabel: 'Save',
    onSubmit: async (v) => {
      await act(() => updatePatientMember(p.id, m.memberId!, m.isSelf ? { name: v.name, dob: v.dob, gender: v.gender } : memberInput(v)), 'Saved')
      done()
    },
  })

export const removeMember = (p: PatientDetail, m: PatientMedical, done: () => void) =>
  confirmAction({
    title: `Remove ${m.name} from ${p.name}’s family?`,
    description: 'Their past consultations, lab results and orders stay in the records. Recorded in the patient’s activity.',
    confirmLabel: 'Remove',
    destructive: true,
    onConfirm: async () => {
      await act(() => removePatientMember(p.id, m.memberId!), 'Family member removed')
      done()
    },
  })

export const editMedical = (p: PatientDetail, m: PatientMedical, done: () => void) =>
  openForm<{ bloodGroup: string; heightCm?: number; weightKg?: number; allergies: string; conditions: string; medications: string; surgeries: string }>({
    title: `Medical details · ${m.name}`,
    description: 'Separate several with commas. Only what the patient (or their family) tells you; doctors see these at every consultation.',
    fields: [
      { name: 'bloodGroup', label: 'Blood group', type: 'select', options: BLOOD },
      { name: 'heightCm', label: 'Height (cm)', type: 'number', min: 30, max: 250 },
      { name: 'weightKg', label: 'Weight (kg)', type: 'number', min: 1, max: 300 },
      { name: 'allergies', label: 'Allergies', type: 'textarea', full: true, placeholder: 'e.g. Penicillin, Peanuts' },
      { name: 'conditions', label: 'Conditions', type: 'textarea', full: true, placeholder: 'e.g. Asthma, Type 2 diabetes' },
      { name: 'medications', label: 'Current medications', type: 'textarea', full: true },
      { name: 'surgeries', label: 'Past surgeries', type: 'textarea', full: true },
    ],
    initial: { bloodGroup: m.blood && m.blood !== '—' ? m.blood : '', heightCm: m.heightCm ?? undefined, weightKg: m.weightKg ?? undefined, allergies: m.allergies.join(', '), conditions: m.conditions.join(', '), medications: m.medications.join(', '), surgeries: m.surgeries.join(', ') },
    submitLabel: 'Save medical details',
    onSubmit: async (v) => {
      await act(
        () =>
          updatePatientMedical(p.id, m.memberId!, {
            ...(v.bloodGroup ? { bloodGroup: v.bloodGroup } : {}),
            heightCm: v.heightCm ?? null,
            weightKg: v.weightKg ?? null,
            allergies: list(v.allergies),
            conditions: list(v.conditions),
            medications: list(v.medications),
            surgeries: list(v.surgeries),
          }),
        'Medical details saved',
      )
      done()
    },
  })

const addressFields = [
  { name: 'label', label: 'Label', type: 'select' as const, required: true, options: LABELS },
  { name: 'phone', label: 'Contact phone', type: 'tel' as const, required: true, validate: PHONE },
  { name: 'line', label: 'Flat, building, street', required: true, full: true, validate: (v: unknown) => (String(v).length < 5 ? 'At least 5 characters.' : undefined) },
  { name: 'area', label: 'Area / locality', required: true },
  { name: 'city', label: 'City' },
  { name: 'pincode', label: 'PIN code', required: true, validate: PIN },
]
type AddressValues = { label: string; phone: string; line: string; area: string; city: string; pincode: string }
const addressBody = (v: AddressValues) => ({ ...v, phone: v.phone.replace(/\D/g, '').slice(-10), city: v.city || null })

export const addAddress = (p: PatientDetail, done: () => void) =>
  openForm<AddressValues>({
    title: `Add an address · ${p.name}`,
    description: 'Used for medicine deliveries and home sample collection. The first address becomes the default.',
    fields: addressFields,
    initial: { label: 'home', phone: p.mobile && !p.mobile.includes('•') ? p.mobile : '', city: p.city ?? '' },
    submitLabel: 'Add address',
    onSubmit: async (v) => {
      await act(() => addPatientAddress(p.id, addressBody(v)), 'Address added')
      done()
    },
  })

export const editAddress = (p: PatientDetail, a: PatientAddress, done: () => void) =>
  openForm<AddressValues>({
    title: 'Edit address',
    description: 'Orders and bookings already placed keep the address they were placed with.',
    fields: addressFields,
    initial: { label: a.label, phone: a.phone, line: a.line, area: a.area, city: a.city, pincode: a.pincode },
    submitLabel: 'Save address',
    onSubmit: async (v) => {
      await act(() => updatePatientAddress(p.id, a.id, addressBody(v)), 'Address saved')
      done()
    },
  })

export const makeDefaultAddress = async (p: PatientDetail, a: PatientAddress, done: () => void) => {
  await act(() => setPatientDefaultAddress(p.id, a.id), 'Default address set')
  done()
}

export const removeAddress = (p: PatientDetail, a: PatientAddress, done: () => void) =>
  confirmAction({
    title: 'Remove this address?',
    description: `${a.line}, ${a.area}. Orders and bookings already placed keep it.`,
    confirmLabel: 'Remove',
    destructive: true,
    onConfirm: async () => {
      await act(() => removePatientAddress(p.id, a.id), 'Address removed')
      done()
    },
  })
