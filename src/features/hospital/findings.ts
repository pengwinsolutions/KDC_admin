import { act } from '@/lib/task'
import { getHospitalFees, getRegistrations, raiseFinding, type FindingKind } from '@/services/hospital.service'
import { openForm, type FormField } from '@/store/overlay.store'
import type { Option } from '@/types'

/** The server's findingCategories. */
export const FINDING_CATEGORY: Record<string, string> = {
  late: 'Joined late',
  missed: 'Didn’t come',
  cancelled: 'Cancelled by doctor',
  length: 'Length of the consultation',
  records: 'Notes or prescription',
  money: 'Refund or fee',
  registration: 'Registration or documents',
  schedule: 'Working hours or time off',
  conduct: 'Conduct',
  busy: 'Doctor busy or unavailable',
  other: 'Other',
}
/** What each team raises. */
const pick = (...keys: string[]) => Object.fromEntries(keys.map((k) => [k, FINDING_CATEGORY[k]]))
export const CATEGORIES: Record<FindingKind, Record<string, string>> = {
  audit: pick('late', 'missed', 'cancelled', 'length', 'records', 'money', 'registration', 'schedule', 'conduct', 'other'),
  business: pick('busy', 'schedule', 'money', 'late', 'missed', 'cancelled', 'other'),
}
export const SEVERITY = { low: { label: 'Low', tone: 'neutral' }, medium: { label: 'Medium', tone: 'pending' }, high: { label: 'High', tone: 'danger' } } as const
export const asOptions = (labels: Record<string, string>): Option[] => Object.entries(labels).map(([value, label]) => ({ value, label }))

export const noteField = (label: string, hint?: string): FormField => ({ name: 'note', label, type: 'textarea', required: true, full: true, hint, validate: (v) => (String(v).trim().length < 5 ? 'Write at least a few words' : String(v).trim().length > 1000 ? 'Use at most 1,000 characters' : undefined) })

/** A finding (Audit) or a request (Business) about a booking, about a doctor, or (with neither) about a doctor chosen in the form. */
export async function openRaiseFinding(after: () => void, about?: { booking?: string; doctor?: string; name: string; category?: string }, kind: FindingKind = 'audit') {
  const audit = kind === 'audit'
  // act() has told the person already if the doctors couldn't be loaded.
  const doctors = about ? [] : await (audit ? getRegistrations() : getHospitalFees()).then((r): { code: string; name: string }[] => r.rows).catch(() => null)
  openForm<{ doctor?: string; category: string; severity: string; dueOn: string; note: string }>({
    title: audit ? 'Raise a finding' : 'Ask the Doctors team',
    description: about ? `${about.booking ? `${about.booking}, ` : ''}${about.name}. The Doctors team will be asked to answer it.` : 'The Doctors team will be asked to answer it.',
    fields: [
      ...(about ? [] : [{ name: 'doctor', label: 'Doctor', type: 'select', required: true, full: true, options: (doctors ?? []).map((d) => ({ value: d.code, label: d.name })) } satisfies FormField]),
      { name: 'category', label: 'About', type: 'select', required: true, options: asOptions(CATEGORIES[kind]) },
      { name: 'severity', label: audit ? 'Severity' : 'Priority', type: 'select', required: true, options: asOptions({ low: 'Low', medium: 'Medium', high: 'High' }) },
      { name: 'dueOn', label: 'Answer by (optional)', type: 'date' },
      noteField(audit ? 'What you found' : 'What you need', 'Don’t write patients’ names or health details.'),
    ],
    initial: { category: about?.category ?? '', severity: 'medium' },
    submitLabel: audit ? 'Raise finding' : 'Send request',
    onSubmit: async ({ dueOn, doctor, ...v }) => {
      await act(() => raiseFinding(kind, { ...v, dueOn: dueOn || undefined, ...(about?.booking ? { booking: about.booking } : { doctor: about?.doctor ?? doctor }) }), (f) => (audit ? `Finding ${f.code} raised` : `Request ${f.code} sent`))
      after()
    },
  })
}
