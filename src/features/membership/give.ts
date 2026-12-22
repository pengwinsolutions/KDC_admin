import { toast } from 'sonner'
import { errorText } from '@/lib/api/errors'
import { rupee } from '@/lib/format'
import { act } from '@/lib/task'
import { getPlans, grantMember } from '@/services/membership.service'
import { listPatients } from '@/services/patients.service'
import { openForm } from '@/store/overlay.store'

/** Give a plan for free: starts at once, recorded as ₹0. */
export async function giveSubscription(patient: { id: string; name: string }, done: () => void) {
  try {
    const { plans } = await getPlans()
    if (!plans.length) return void toast.error('Create a plan first, under Manage plans.')
    openForm<{ planId: string; reason: string }>({
      title: `Give ${patient.name} a subscription`,
      description: 'Free for them. It starts now, and they get a notification.',
      fields: [
        { name: 'planId', label: 'Plan', type: 'select', required: true, full: true, options: plans.map((p) => ({ value: p.id, label: `${p.name}, ${p.discount}% off (worth ${rupee(p.price)})${p.active ? '' : ', not on sale'}` })) },
        { name: 'reason', label: 'Reason', required: true, full: true, placeholder: 'e.g. Staff benefit, goodwill after a complaint', hint: 'Only your team sees this. It goes in the audit log with your name.', validate: (v) => (String(v).trim().length < 3 ? 'At least 3 characters.' : undefined) },
      ],
      submitLabel: 'Give subscription',
      onSubmit: async (v) => {
        await act(() => grantMember(patient.id, v.planId, v.reason), `${patient.name} now has KDC+ Plus`)
        done()
      },
    })
  } catch (e) {
    toast.error(errorText(e))
  }
}

/** Finds the patient first, so the next step shows whose subscription it will be. */
export const findAndGive = (done: () => void) =>
  openForm<{ mobile: string }>({
    title: 'Give a subscription',
    description: 'Find the patient by the mobile number they sign in with.',
    fields: [{ name: 'mobile', label: 'Patient’s mobile number', type: 'tel', required: true, full: true, placeholder: '98765 43210', validate: (v) => (/^[6-9]\d{9}$/.test(tenDigits(String(v))) ? undefined : 'Enter a 10-digit mobile number.') }],
    submitLabel: 'Find patient',
    onSubmit: async (v) => {
      const { rows } = await listPatients({ page: 1, pageSize: 2, q: tenDigits(v.mobile) })
      const problem = rows.length !== 1 ? 'No patient has this mobile number. They need to sign up in the app first.' : rows[0].isMember ? `${rows[0].name} already has KDC+ Plus. Extend it from the list instead.` : null
      if (problem) {
        toast.error(problem)
        throw new Error(problem) // keeps the form open
      }
      // After this form has closed itself.
      setTimeout(() => void giveSubscription(rows[0], done))
    },
  })

const tenDigits = (v: string) => v.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '')
