import { act, fire } from '@/lib/task'
import { setDoctorStatus } from '@/services/doctors.service'
import type { ConfirmOptions } from '@/store/overlay.store'
import type { DoctorRow, DoctorStatus } from '@/types'

type Target = Pick<DoctorRow, 'id' | 'name'>

/** POST …/status needs a 3 to 255 character reason. */
export const validateReason = (r: string) => (r.length < 3 || r.length > 255 ? '3 to 255 characters.' : undefined)

export const editHref = (d: Pick<DoctorRow, 'id'>) => `/doctors/${encodeURIComponent(d.id)}/edit`

export function suspendDoctor(d: Target, done: () => void): ConfirmOptions {
  return {
    title: `Suspend ${d.name}?`,
    description: 'They leave the directory and can’t take bookings. Upcoming appointments are cancelled with a full refund. Recorded in the audit log.',
    confirmLabel: 'Suspend',
    destructive: true,
    reason: { label: 'Reason', placeholder: 'Why is this doctor being suspended?', validate: validateReason },
    onConfirm: async (reason) => {
      await act(() => setDoctorStatus(d.id, 'suspended', reason), 'Doctor suspended')
      done()
    },
  }
}

export function markOnLeave(d: Target, done: () => void): ConfirmOptions {
  return {
    title: `Mark ${d.name} on leave?`,
    description: 'They go off duty and patients can’t book new slots. Existing appointments stay; move or cancel them one by one.',
    confirmLabel: 'Mark on leave',
    reason: { label: 'Reason', placeholder: 'e.g. Family function until 2 Dec', validate: validateReason },
    onConfirm: async (reason) => {
      await act(() => setDoctorStatus(d.id, 'on_leave', reason), 'Doctor marked on leave')
      done()
    },
  }
}

export const changeDoctorStatus = (d: Target, status: DoctorStatus, done: () => void) =>
  fire(() => setDoctorStatus(d.id, status), `Doctor set to ${status === 'on_leave' ? 'on leave' : status}`, done)
