import { nowIso } from '@/lib/clock'
import { count, fromDateTimeInputs, toDateInput, toTimeInput } from '@/lib/format'
import { opts } from '@/lib/options'
import { act } from '@/lib/task'
import { createBreach, notifyBreach, updateBreach } from '@/services/breaches.service'
import { confirmAction, openForm, type FieldValue, type FormField } from '@/store/overlay.store'
import type { Breach, BreachAudience, BreachInput } from '@/types'

/** The three reports the law asks for; two have a fixed deadline. */
export const REPORTS = [
  { field: 'certInReportedAt', label: 'CERT-In report', deadline: 'certIn' },
  { field: 'boardIntimatedAt', label: 'Data Protection Board: first intimation', deadline: null },
  { field: 'boardReportedAt', label: 'Data Protection Board: detailed report', deadline: 'boardReport' },
] as const
type Report = (typeof REPORTS)[number]

const iso = (d: FieldValue, t: FieldValue) => (d && t ? fromDateTimeInputs(String(d), String(t)) : null)
const notFuture = (at: string | null) => (at && at > nowIso() ? 'Not in the future.' : undefined)
const length = (min: number, max: number) => (v: FieldValue) => {
  const n = String(v).trim().length
  return n < min || n > max ? `Between ${min} and ${count(max)} characters.` : undefined
}
const area = (name: string, label: string, hint?: string): FormField => ({ name, label, type: 'textarea', full: true, hint })

type Values = Record<'title' | 'description' | 'discoveredDate' | 'discoveredTime' | 'occurredDate' | 'occurredTime' | 'location' | 'likelyImpact' | 'mitigation' | 'safetySteps' | 'cause' | 'remedialMeasures', string> & { affectedCount?: number; status?: Breach['status'] }

/** Records a breach (null), or edits one. */
export const openBreachForm = (b: Breach | null, done: (b: Breach) => void) =>
  openForm<Values>({
    title: b ? `Edit ${b.id}` : 'Record a data breach',
    description: 'Times are in IST. The CERT-In and Data Protection Board deadlines run from when it was discovered.',
    fields: [
      { name: 'title', label: 'Title', required: true, full: true, validate: length(3, 160) },
      { ...area('description', 'What happened', 'Patients see this when they are notified.'), required: true, validate: length(10, 4000) },
      { name: 'discoveredDate', label: 'Discovered on', type: 'date', required: true },
      { name: 'discoveredTime', label: 'Discovered at', type: 'time', required: true, validate: (t, all) => notFuture(iso(all.discoveredDate, t)) },
      { name: 'occurredDate', label: 'Happened on', type: 'date', hint: 'Leave blank if not known.', validate: (d, all) => (!d && all.occurredTime ? 'Enter the date too.' : undefined) },
      {
        name: 'occurredTime', label: 'Happened at', type: 'time',
        validate: (t, all) => {
          if (all.occurredDate && !t) return 'Enter the time too.'
          const at = iso(all.occurredDate, t)
          const found = iso(all.discoveredDate, all.discoveredTime)
          return at && found && at > found ? 'Not after it was discovered.' : undefined
        },
      },
      { name: 'location', label: 'Location', hint: 'The system or place.' },
      { name: 'affectedCount', label: 'People affected', type: 'number', min: 0, hint: 'Leave blank if not known.', validate: (v) => (v !== '' && !Number.isInteger(Number(v)) ? 'A whole number.' : undefined) },
      area('likelyImpact', 'Likely impact', 'Needed before patients can be notified.'),
      area('mitigation', 'What was done to limit it', 'Needed before patients can be notified.'),
      area('safetySteps', 'What patients should do', 'Needed before patients can be notified.'),
      area('cause', 'Cause'),
      area('remedialMeasures', 'Measures to prevent it happening again'),
      ...(b ? [{ name: 'status', label: 'Status', type: 'select' as const, required: true, options: opts(['open', 'contained', 'closed']), hint: 'Can be closed once all three reports are marked as reported.' }] : []),
    ],
    initial: b
      ? {
          title: b.title, description: b.description, location: b.location ?? '', affectedCount: b.affectedCount ?? undefined, likelyImpact: b.likelyImpact ?? '', mitigation: b.mitigation ?? '', safetySteps: b.safetySteps ?? '',
          cause: b.cause ?? '', remedialMeasures: b.remedialMeasures ?? '', status: b.status, discoveredDate: toDateInput(b.discoveredAt), discoveredTime: toTimeInput(b.discoveredAt),
          ...(b.occurredAt ? { occurredDate: toDateInput(b.occurredAt), occurredTime: toTimeInput(b.occurredAt) } : {}),
        }
      : { discoveredDate: toDateInput(nowIso()), discoveredTime: toTimeInput(nowIso()) },
    submitLabel: b ? 'Save changes' : 'Record breach',
    onSubmit: async ({ discoveredDate, discoveredTime, occurredDate, occurredTime, ...v }) => {
      const input: BreachInput = {
        title: v.title, description: v.description, discoveredAt: iso(discoveredDate, discoveredTime)!, occurredAt: iso(occurredDate, occurredTime), location: v.location || null, affectedCount: v.affectedCount ?? null,
        likelyImpact: v.likelyImpact || null, mitigation: v.mitigation || null, safetySteps: v.safetySteps || null, cause: v.cause || null, remedialMeasures: v.remedialMeasures || null, ...(v.status ? { status: v.status } : {}),
      }
      // Creating: blanks are left out. Editing: null clears them.
      done(await (b ? act(() => updateBreach(b.id, input), 'Breach updated') : act(() => createBreach(Object.fromEntries(Object.entries(input).filter(([, x]) => x !== null))), 'Breach recorded')))
    },
  })

export const markReported = (b: Breach, r: Report, done: () => void) => {
  const at = b[r.field] ?? nowIso()
  openForm<{ date: string; time: string }>({
    title: `${r.label}: mark as reported`,
    description: 'When the report was sent (IST).',
    fields: [
      { name: 'date', label: 'Date', type: 'date', required: true },
      { name: 'time', label: 'Time', type: 'time', required: true, validate: (t, all) => notFuture(iso(all.date, t)) },
    ],
    initial: { date: toDateInput(at), time: toTimeInput(at) },
    submitLabel: 'Mark as reported',
    onSubmit: async (v) => {
      await act(() => updateBreach(b.id, { [r.field]: iso(v.date, v.time) }), 'Marked as reported')
      done()
    },
  })
}

export const clearReported = (b: Breach, r: Report, done: () => void) =>
  confirmAction({
    title: `Clear “${r.label}”?`,
    description: 'It will show as not reported.',
    confirmLabel: 'Clear',
    destructive: true,
    onConfirm: async () => {
      await act(() => updateBreach(b.id, { [r.field]: null }), 'Cleared')
      done()
    },
  })

const MAX_CODES = 1000
const codesOf = (v: FieldValue) => [...new Set(String(v).toUpperCase().split(/[\s,;]+/).filter(Boolean))]

export const notifyPeople = (b: Breach, done: () => void) =>
  openForm<{ audience: BreachAudience; codes: string }>({
    title: 'Notify affected people?',
    description: 'Each person gets an in-app notification, a push and an email with what happened, its likely impact, what was done and what they should do. This can’t be undone. Nobody is told twice.',
    fields: [
      { name: 'audience', label: 'Who to notify', type: 'select', required: true, full: true, options: [{ value: 'listed', label: 'Only the patients listed below' }, { value: 'all', label: 'Every KDC+ patient' }, { value: 'doctors', label: 'All doctors' }, { value: 'agents', label: 'All agents' }] },
      {
        name: 'codes', label: 'Patient codes', type: 'textarea', full: true, placeholder: 'KP…', hint: 'Separated by commas, spaces or new lines. Used only for the patients listed.',
        validate: (v, all) => {
          if (all.audience !== 'listed') return undefined
          const n = codesOf(v).length
          return !n ? 'Enter at least one patient code.' : n > MAX_CODES ? `At most ${count(MAX_CODES)} at a time; this is ${count(n)}.` : undefined
        },
      },
    ],
    submitLabel: 'Notify',
    onSubmit: async (v) => {
      await act(() => notifyBreach(b.id, v.audience, v.audience === 'listed' ? codesOf(v.codes) : undefined), (r) => `${count(r.peopleNotified)} ${r.peopleNotified === 1 ? 'person' : 'people'} notified so far`)
      done()
    },
  })
