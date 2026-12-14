import { act, fire } from '@/lib/task'
import { changePatientMobile, notifyPatient, setPatientStatus } from '@/services/patients.service'
import type { ConfirmOptions, FormOptions } from '@/store/overlay.store'
import type { Patient } from '@/types'

/** Add and edit are full pages: /patients/new and /patients/:id/edit (PatientFormScreen). */
export const editHref = (p: Pick<Patient, 'id'>) => `/patients/${encodeURIComponent(p.id)}/edit`

export function suspendPatient(p: Patient, done: () => void): ConfirmOptions {
  return {
    title: `Suspend ${p.name}?`,
    description: 'They are signed out on every device and can’t book consultations or place orders until reactivated. Their upcoming appointments, open lab bookings and medicine orders not yet out for delivery are cancelled with a full refund (reactivating doesn’t restore them). Recorded in the audit log.',
    confirmLabel: 'Suspend',
    destructive: true,
    reason: { label: 'Reason', placeholder: 'Why is this account being suspended?' },
    onConfirm: async (reason) => {
      await act(() => setPatientStatus(p.id, 'suspended', reason), 'Patient suspended')
      done()
    },
  }
}

/** The mobile number is the patient's sign-in, so changing it signs them out everywhere. */
export function changeMobileForm(p: Patient, done: () => void): FormOptions<{ mobile: string; reason: string }> {
  return {
    title: `Change ${p.name}’s mobile number`,
    description: `They sign in with this number from now on, and are signed out on every device (whoever has the old phone loses access). Their records, bookings and orders stay with the account. Current number: ${p.mobile || 'none'}. Recorded in the audit log.`,
    fields: [
      {
        name: 'mobile',
        label: 'New mobile number',
        type: 'tel',
        required: true,
        full: true,
        placeholder: '98765 43210',
        hint: 'Indian mobile, 10 digits. Confirm it with the patient first, e.g. on a call.',
        validate: (v) => {
          const digits = String(v).replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '')
          if (!/^[6-9]\d{9}$/.test(digits)) return 'Enter a 10-digit Indian mobile number'
          if (digits === p.mobile.replace(/\D/g, '').slice(-10)) return 'This is already the patient’s number'
          return undefined
        },
      },
      { name: 'reason', label: 'Reason', type: 'textarea', required: true, full: true, placeholder: 'e.g. Lost their SIM; identity confirmed on a call', validate: (v) => (String(v).trim().length < 5 ? 'Write a short reason (at least 5 characters)' : undefined) },
    ],
    submitLabel: 'Change number',
    onSubmit: async (v) => {
      const mobile = v.mobile.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '')
      await act(() => changePatientMobile(p.id, mobile, v.reason), 'Mobile number changed. The patient was signed out and signs in with the new number.')
      done()
    },
  }
}

export const reactivatePatient = (p: Patient, done: () => void) => fire(() => setPatientStatus(p.id, 'active'), 'Patient reactivated', done)

export function sendPatientNotification(p: Patient): FormOptions<{ title: string; body: string }> {
  return {
    title: `Message ${p.name}`,
    description: 'They get it in the KDC+ app’s inbox and as a notification on their phone. Recorded in the activity log.',
    fields: [
      { name: 'title', label: 'Title', required: true, full: true, placeholder: 'e.g. Your report is ready', validate: (v) => (String(v).trim().length < 3 ? 'At least 3 characters' : String(v).trim().length > 80 ? 'At most 80 characters' : undefined) },
      { name: 'body', label: 'Message', type: 'textarea', required: true, full: true, validate: (v) => (String(v).trim().length < 5 ? 'At least 5 characters' : String(v).trim().length > 500 ? 'At most 500 characters' : undefined) },
    ],
    submitLabel: 'Send',
    onSubmit: async (v) => {
      await act(() => notifyPatient(p.id, v.title, v.body), 'Message sent')
    },
  }
}
