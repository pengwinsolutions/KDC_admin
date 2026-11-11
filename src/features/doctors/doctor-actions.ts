import { act, fire } from '@/lib/task'
import { setDoctorStatus, updateDoctor, type DoctorUpdate } from '@/services/doctors.service'
import type { ConfirmOptions, FormOptions } from '@/store/overlay.store'
import type { Doctor, DoctorStatus } from '@/types'

export function editDoctor(d: Doctor, done: () => void): FormOptions<DoctorUpdate> {
  return {
    title: `Edit ${d.name}`,
    description: 'Fee and commission changes apply to new bookings only.',
    fields: [
      { name: 'hospital', label: 'Hospital', required: true },
      { name: 'locality', label: 'Locality', required: true },
      { name: 'mobile', label: 'Mobile', type: 'tel', required: true },
      { name: 'email', label: 'Email', type: 'email', required: true },
      { name: 'video', label: 'Video fee (₹)', type: 'number', required: true, min: 0, max: 10000 },
      { name: 'audio', label: 'Audio fee (₹)', type: 'number', required: true, min: 0, max: 10000 },
      { name: 'clinic', label: 'In-person fee (₹)', type: 'number', required: true, min: 0, max: 10000 },
      { name: 'commissionPct', label: 'Commission (%)', type: 'number', required: true, min: 0, max: 50 },
    ],
    initial: { hospital: d.hospital, locality: d.locality, mobile: d.mobile, email: d.email, video: d.fees.video, audio: d.fees.audio, clinic: d.fees.clinic, commissionPct: d.commissionPct },
    submitLabel: 'Save changes',
    onSubmit: async (v) => {
      await act(() => updateDoctor(d.id, v), 'Doctor updated')
      done()
    },
  }
}

export function suspendDoctor(d: Doctor, done: () => void): ConfirmOptions {
  return {
    title: `Suspend ${d.name}?`,
    description: 'They will be removed from search and cannot take new bookings.',
    confirmLabel: 'Suspend',
    destructive: true,
    reason: { label: 'Reason', placeholder: 'Why is this doctor being suspended?' },
    onConfirm: async (reason) => {
      await act(() => setDoctorStatus(d.id, 'suspended', reason), 'Doctor suspended')
      done()
    },
  }
}

export const changeDoctorStatus = (d: Doctor, status: DoctorStatus, done: () => void) =>
  fire(() => setDoctorStatus(d.id, status), `Doctor set to ${status === 'on_leave' ? 'on leave' : status}`, done)
