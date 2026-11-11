import { act, fire } from '@/lib/task'
import { CITIES } from '@/services/reference.service'
import { createPatient, notifyPatient, setPatientStatus, updatePatient, type PatientInput } from '@/services/patients.service'
import type { ConfirmOptions, FormField, FormOptions } from '@/store/overlay.store'
import type { Patient } from '@/types'
import { plainOpts } from '@/lib/options'

export const patientFormFields: FormField[] = [
  { name: 'name', label: 'Full name', required: true, full: true },
  { name: 'mobile', label: 'Mobile', type: 'tel', required: true, placeholder: '+91 98765 43210' },
  { name: 'email', label: 'Email', type: 'email', required: true },
  { name: 'age', label: 'Age', type: 'number', required: true, min: 0, max: 120 },
  { name: 'gender', label: 'Gender', type: 'select', required: true, options: plainOpts(['Male', 'Female']) },
  { name: 'blood', label: 'Blood group', type: 'select', required: true, options: plainOpts(['O+', 'A+', 'B+', 'AB+', 'O−', 'A−', 'B−', 'AB−']) },
  { name: 'city', label: 'City', type: 'select', required: true, options: plainOpts(CITIES.map((c) => c.city)) },
  { name: 'conditions', label: 'Conditions', full: true, hint: 'Comma separated' },
  { name: 'allergies', label: 'Allergies', full: true, hint: 'Comma separated' },
]

export const patientToInitial = (p: Patient) => ({
  name: p.name, mobile: p.mobile, email: p.email, age: p.age, gender: p.gender, blood: p.blood, city: p.city, conditions: p.conditions.join(', '), allergies: p.allergies.join(', '),
})

export function savePatient(p: Patient | null, initial: FormOptions['initial'], done: () => void): FormOptions<PatientInput> {
  return {
    title: p ? `Edit ${p.name}` : 'Add patient',
    fields: patientFormFields,
    initial,
    submitLabel: p ? 'Save changes' : 'Add patient',
    onSubmit: async (values) => {
      await act(() => (p ? updatePatient(p.id, values) : createPatient(values)), p ? 'Patient updated' : 'Patient added')
      done()
    },
  }
}

export function suspendPatient(p: Patient, done: () => void): ConfirmOptions {
  return {
    title: `Suspend ${p.name}?`,
    description: 'They will not be able to book consultations or place orders until reactivated.',
    confirmLabel: 'Suspend',
    destructive: true,
    reason: { label: 'Reason', placeholder: 'Why is this account being suspended?' },
    onConfirm: async (reason) => {
      await act(() => setPatientStatus(p.id, 'suspended', reason), 'Patient suspended')
      done()
    },
  }
}

export const reactivatePatient = (p: Patient, done: () => void) => fire(() => setPatientStatus(p.id, 'active'), 'Patient reactivated', done)

export function sendPatientNotification(p: Patient): FormOptions<{ title: string; body: string }> {
  return {
    title: `Notify ${p.name}`,
    fields: [
      { name: 'title', label: 'Title', required: true, full: true },
      { name: 'body', label: 'Message', type: 'textarea', required: true, full: true },
    ],
    submitLabel: 'Send',
    onSubmit: async (v) => {
      await act(() => notifyPatient(p.id, v.title), 'Notification sent')
    },
  }
}
