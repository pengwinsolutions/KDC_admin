import type { BackupRun, DataProcessor, IdentityCheck, ListParams, OpenedAccount, PrivacyChecklist, ProcessorInput, RetainedAccount } from '@/types'
import { nowIso, nowMs } from '@/lib/clock'
import { toDateInput } from '@/lib/format'
import { at } from '@/mock-data/random'
import { ApiError, audit, db, query, respond } from './core'

/** Demo only: kept in memory, so a reload starts over. */
const checks: IdentityCheck[] = [
  { id: 3, name: 'Kavya Reddy', patientCode: 'KP000003', dob: '1988-04-12', document: 'aadhaar_masked', status: 'pending', rejectReason: null, hasFile: true, submittedAt: at(1, 10), reviewedAt: null },
  { id: 2, name: 'Imran Shaikh', patientCode: 'KP000002', dob: '1991-09-30', document: 'pan', status: 'approved', rejectReason: null, hasFile: false, submittedAt: at(5, 16), reviewedAt: at(4, 11) },
  { id: 1, name: 'Suresh Naidu', patientCode: 'KP000001', dob: '1985-01-22', document: 'voter_id', status: 'rejected', rejectReason: 'The photo is blurred.', hasFile: false, submittedAt: at(9, 9), reviewedAt: at(8, 12) },
]
let processors: Omit<DataProcessor, 'contract'>[] = [
  { id: 1, name: 'Cashfree', purpose: 'Online payments', dataShared: 'Name, mobile, amount', countries: 'India', inUse: true, contractSignedOn: '2026-01-15', contractEndsOn: '2028-01-14', contractReference: 'Contracts/Cashfree.pdf', updatedAt: at(60) },
  { id: 2, name: 'MSG91', purpose: 'SMS', dataShared: 'Mobile, message', countries: null, inUse: true, contractSignedOn: null, contractEndsOn: null, contractReference: null, updatedAt: at(60) },
]
const backups: BackupRun[] = [
  { id: 2, status: 'failed', sizeBytes: null, tableCount: null, rowCount: null, error: 'The storage did not answer', startedAt: at(0, 2), finishedAt: at(0, 2, 1), verifiedAt: null, available: false },
  { id: 1, status: 'ok', sizeBytes: 4_812_300, tableCount: 118, rowCount: 60_412, error: null, startedAt: at(1, 2), finishedAt: at(1, 2, 1), verifiedAt: at(1, 2, 1), available: true },
]
const retained: RetainedAccount[] = [{ userId: 412, deletedAt: at(20, 14), eraseAfter: at(-345, 14) }]

const withContract = (p: Omit<DataProcessor, 'contract'>): DataProcessor => ({ ...p, contract: !p.contractSignedOn ? 'missing' : p.contractEndsOn && p.contractEndsOn < toDateInput(nowIso()) ? 'ended' : 'signed' })
function find<T>(rows: T[], match: (r: T) => boolean): T {
  const row = rows.find(match)
  if (!row) throw new ApiError('Record not found.', 404)
  return row
}

export const getChecklist = () =>
  respond((): PrivacyChecklist => {
    const s = db().settings
    const used = processors.filter((p) => p.inUse).map(withContract)
    const unsigned = used.filter((p) => p.contract !== 'signed').length
    const unplaced = used.filter((p) => !p.countries).length
    const item = (key: string, label: string, done: boolean, detail: string) => ({ key, label, done, detail: done ? null : detail })
    return {
      items: [
        item('grievance_officer', 'Grievance Officer named', Boolean(s.officerName), 'Patients are not told who to complain to.'),
        item('company_details', 'Company registration number and court city published', Boolean(s.cin && s.jurisdictionCity), 'Missing from the legal pages.'),
        item('contracts', 'Contract signed with every provider in use', used.length > 0 && !unsigned, `${unsigned} without a current contract.`),
        item('locations', 'Processing countries recorded for every provider in use', used.length > 0 && !unplaced, `${unplaced} not recorded.`),
        item('retention', 'Retention periods approved', Boolean(s.retentionApprovedOn), 'Management has not approved them.'),
        item('breach_plan', 'Breach procedure approved, with a lead named', Boolean(s.breachPlanApprovedOn && s.incidentLead), 'Not approved, or no lead named.'),
        item('breach_rehearsal', 'Breach procedure rehearsed in the last year', s.breachPlanRehearsedOn > toDateInput(new Date(nowMs() - 365 * 86_400_000).toISOString()), 'No recent rehearsal recorded.'),
        item('backups', 'Verified backup in the last two days', backups.some((b) => b.verifiedAt && Date.parse(b.verifiedAt) > nowMs() - 2 * 86_400_000), 'No good backup yet.'),
        item('guardian_id', 'Guardian ID required before a child is added', s.guardianIdRequired, 'Asked for, but not required.'),
      ],
      pendingIdentityChecks: checks.filter((c) => c.status === 'pending').length,
    }
  })

export const listIdentityChecks = (params: ListParams) => respond(() => query(checks, params, { search: [] }))
export const identityFile = (id: number) =>
  respond((): { blob: Blob; name: string | null } => {
    const c = find(checks, (x) => x.id === id && x.hasFile)
    return { blob: new Blob([`Demo: the ID ${c.name} uploaded would open here.`], { type: 'text/plain' }), name: null }
  })
const decide = (id: number, rejectReason: string | null) =>
  respond((): unknown => {
    const c = find(checks, (x) => x.id === id)
    if (c.status !== 'pending') throw new ApiError('This ID was already decided', 409)
    Object.assign(c, { status: rejectReason ? 'rejected' : 'approved', rejectReason, hasFile: false, reviewedAt: nowIso() })
    audit(rejectReason ? 'Rejected guardian ID' : 'Approved guardian ID', c.patientCode)
    return c
  })
export const approveIdentity = (id: number) => decide(id, null)
export const rejectIdentity = (id: number, reason: string) => decide(id, reason)

export const listProcessors = (params: ListParams) => respond(() => query(processors.map(withContract), params, { search: [] }))
export const createProcessor = (input: ProcessorInput) =>
  respond(() => {
    const row = { ...input, id: Math.max(0, ...processors.map((p) => p.id)) + 1, updatedAt: nowIso() }
    processors = [...processors, row]
    audit('Added provider', row.name)
    return withContract(row)
  })
export const updateProcessor = (id: number, input: ProcessorInput) =>
  respond(() => {
    const row = Object.assign(find(processors, (p) => p.id === id), input, { updatedAt: nowIso() })
    audit('Updated provider', row.name)
    return withContract(row)
  })
export const removeProcessor = (id: number) =>
  respond((): unknown => {
    const { name } = find(processors, (p) => p.id === id)
    processors = processors.filter((p) => p.id !== id)
    audit('Deleted provider', name)
    return null
  })

export const listBackups = (params: ListParams) => respond(() => query(backups, params, { search: [] }))
export const backUpNow = () =>
  respond(() => {
    const now = nowIso()
    const row: BackupRun = { ...find(backups, (b) => b.status === 'ok'), id: backups.length + 1, startedAt: now, finishedAt: now, verifiedAt: now }
    backups.unshift(row)
    audit('Started backup', String(row.id))
    return row
  }, 1500)
export const backupFile = (id: number) => respond((): { blob: Blob; name: string | null } => ({ blob: new Blob([`Demo backup ${id}`], { type: 'application/octet-stream' }), name: 'kdcplus-demo.kdcbackup' }))

export const listRetained = (params: ListParams) => respond(() => query(retained, params, { search: [] }))
export const openRetained = (userId: number, reason: string) =>
  respond((): OpenedAccount => {
    const row = find(retained, (r) => r.userId === userId)
    audit(`Opened deleted account: ${reason}`, String(userId))
    return { ...row, name: 'Former Patient', mobile: '9000000412', email: null, createdAt: at(300), signIns: [{ ip: '203.0.113.7', userAgent: 'KDC+ Android 1.4', at: at(30), lastUsedAt: at(21) }] }
  })
