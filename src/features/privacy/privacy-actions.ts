import { saveBlob } from '@/lib/api/http'
import { act, fire } from '@/lib/task'
import { approveIdentity, backUpNow, backupFile, createProcessor, openRetained, rejectIdentity, removeProcessor, updateProcessor } from '@/services/privacy.service'
import { confirmAction, openForm, type FieldValue, type FormField } from '@/store/overlay.store'
import type { BackupRun, DataProcessor, IdentityCheck, OpenedAccount, ProcessorInput, RetainedAccount } from '@/types'

const length = (min: number, max: number) => (v: FieldValue) => {
  const n = String(v).trim().length
  return n < min || n > max ? `Between ${min} and ${max} characters.` : undefined
}
/** Blank, or within the server's limits. */
const optional = (max: number) => (v: FieldValue) => (String(v).trim() ? length(2, max)(v) : undefined)

export const approveId = (c: IdentityCheck, done: () => void) =>
  confirmAction({
    title: `Approve ${c.name ?? c.patientCode}’s ID?`,
    description: 'Approve only if the name and date of birth on the ID match their profile. The ID is then deleted.',
    confirmLabel: 'Approve',
    onConfirm: async () => {
      await act(() => approveIdentity(c.id), 'ID approved and deleted')
      done()
    },
  })

export const rejectId = (c: IdentityCheck, done: () => void) =>
  confirmAction({
    title: `Reject ${c.name ?? c.patientCode}’s ID?`,
    description: 'They are told the reason and can send another. This ID is then deleted.',
    confirmLabel: 'Reject',
    destructive: true,
    reason: { label: 'Reason (shown to the patient)', placeholder: 'The photo is blurred. Send a clearer one.', validate: length(3, 255) },
    onConfirm: async (reason) => {
      await act(() => rejectIdentity(c.id, reason), 'ID rejected and deleted')
      done()
    },
  })

const PROCESSOR_FIELDS: FormField[] = [
  { name: 'name', label: 'Name', required: true, validate: length(2, 120) },
  { name: 'purpose', label: 'What they do for KDC+', required: true, validate: length(2, 160) },
  { name: 'dataShared', label: 'Data shared with them', type: 'textarea', required: true, full: true, validate: length(2, 500) },
  { name: 'countries', label: 'Countries where they process it', placeholder: 'India', validate: optional(255) },
  { name: 'inUse', label: 'In use', type: 'switch' },
  { name: 'contractSignedOn', label: 'Contract signed on', type: 'date', hint: 'Leave blank if there is none.', validate: (v, all) => (!v && all.contractEndsOn ? 'Enter when it was signed.' : undefined) },
  { name: 'contractEndsOn', label: 'Contract ends on', type: 'date', hint: 'Leave blank if it has no end date.', validate: (v, all) => (v && all.contractSignedOn && v < all.contractSignedOn ? 'Not before it was signed.' : undefined) },
  { name: 'contractReference', label: 'Where the signed contract is kept', full: true, validate: optional(255) },
]

/** Adds a provider (null), or edits one. */
export const openProcessorForm = (p: DataProcessor | null, done: () => void) =>
  openForm<Record<Exclude<keyof ProcessorInput, 'inUse'>, string> & { inUse: boolean }>({
    title: p ? `Edit ${p.name}` : 'Add a provider',
    description: 'A company that handles patients’ data for KDC+.',
    fields: PROCESSOR_FIELDS,
    initial: p ? Object.fromEntries(PROCESSOR_FIELDS.map((f) => [f.name, p[f.name as keyof ProcessorInput] ?? ''])) : { inUse: true },
    submitLabel: p ? 'Save changes' : 'Add provider',
    onSubmit: async (v) => {
      const input: ProcessorInput = { ...v, countries: v.countries || null, contractSignedOn: v.contractSignedOn || null, contractEndsOn: v.contractEndsOn || null, contractReference: v.contractReference || null }
      await act(() => (p ? updateProcessor(p.id, input) : createProcessor(input)), p ? 'Provider saved' : 'Provider added')
      done()
    },
  })

export const deleteProcessor = (p: DataProcessor, done: () => void) =>
  confirmAction({
    title: `Delete ${p.name}?`,
    description: 'It is removed from the list of providers. If KDC+ only stopped using it, edit it and turn “In use” off instead.',
    confirmLabel: 'Delete',
    destructive: true,
    onConfirm: async () => {
      await act(() => removeProcessor(p.id), 'Provider deleted')
      done()
    },
  })

/** The server answers 200 for a backup that failed too: its status says which. */
export const startBackup = () =>
  fire(async () => {
    const b = await backUpNow()
    if (b.status !== 'ok') throw new Error(`The backup failed. ${b.error ?? ''}`.trim())
  }, 'Backup done and verified')

export const downloadBackup = (b: BackupRun) =>
  fire(async () => {
    const { blob, name } = await backupFile(b.id)
    saveBlob(blob, name ?? `kdcplus-${b.startedAt.slice(0, 10)}.kdcbackup`)
  }, 'Backup downloaded')

export const openAccount = (r: RetainedAccount, show: (a: OpenedAccount) => void) =>
  confirmAction({
    title: `Open deleted account ${r.userId}?`,
    description: 'Only for a lawful request. Opening it is recorded in the audit log with your name and the reason.',
    confirmLabel: 'Open',
    reason: { label: 'Who asked, and why', placeholder: 'Police notice 41/2026 from…', validate: length(10, 500) },
    onConfirm: async (reason) => show(await act(() => openRetained(r.userId, reason), 'Opened and recorded')),
  })
