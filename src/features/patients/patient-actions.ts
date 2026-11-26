import { act, fire } from '@/lib/task'
import { notifyPatient, setPatientStatus } from '@/services/patients.service'
import type { ConfirmOptions, FormOptions } from '@/store/overlay.store'
import type { Patient } from '@/types'

/** Add and edit are full pages: /patients/new and /patients/:id/edit (PatientFormScreen). */
export const editHref = (p: Pick<Patient, 'id'>) => `/patients/${encodeURIComponent(p.id)}/edit`

export function suspendPatient(p: Patient, done: () => void): ConfirmOptions {
  return {
    title: `Suspend ${p.name}?`,
    description: 'They are signed out on every device and can’t book consultations or place orders until reactivated. Recorded in the audit log.',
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
