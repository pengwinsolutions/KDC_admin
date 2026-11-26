import { act, fire } from '@/lib/task'
import { setDoctorStatus } from '@/services/doctors.service'
import type { ConfirmOptions } from '@/store/overlay.store'
import type { DoctorRow, DoctorStatus } from '@/types'

type Target = Pick<DoctorRow, 'id' | 'name'>

export const editHref = (d: Pick<DoctorRow, 'id'>) => `/doctors/${encodeURIComponent(d.id)}/edit`

export function suspendDoctor(d: Target, done: () => void): ConfirmOptions {
  return {
    title: `Suspend ${d.name}?`,
    description: 'They leave the directory and can’t take bookings. Upcoming appointments are cancelled with a full refund. Recorded in the audit log.',
    confirmLabel: 'Suspend',
    destructive: true,
    reason: { label: 'Reason', placeholder: 'Why is this doctor being suspended?' },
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
    reason: { label: 'Reason', placeholder: 'e.g. Family function until 2 Dec' },
    onConfirm: async (reason) => {
      await act(() => setDoctorStatus(d.id, 'on_leave', reason), 'Doctor marked on leave')
      done()
    },
  }
}

export const changeDoctorStatus = (d: Target, status: DoctorStatus, done: () => void) =>
  fire(() => setDoctorStatus(d.id, status), `Doctor set to ${status === 'on_leave' ? 'on leave' : status}`, done)
