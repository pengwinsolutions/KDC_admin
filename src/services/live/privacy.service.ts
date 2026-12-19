import { api, request } from '@/lib/api/http'
import { listQuery, pagedList } from '@/lib/api/list'
import type { BackupRun, DataProcessor, IdentityCheck, ListParams, OpenedAccount, Paged, PrivacyChecklist, ProcessorInput, RetainedAccount } from '@/types'

const P = '/admin/privacy'
const ID = '/admin/identity-checks'
/** The server reads or writes the whole database before it answers. */
const BACKUP_TIMEOUT_MS = 10 * 60_000

/** These lists come whole from the server (a few hundred rows at most), so paging happens here. */
async function paging<T>(path: string, { page, pageSize }: ListParams): Promise<Paged<T>> {
  const all = await api.get<T[]>(path)
  return { rows: all.slice((page - 1) * pageSize, page * pageSize), total: all.length, page, pageSize }
}

export const getChecklist = () => api.get<PrivacyChecklist>(`${P}/checklist`)

/** GET /admin/identity-checks?status= (pending: the longest waiting first). */
export const listIdentityChecks = (params: ListParams): Promise<Paged<IdentityCheck>> => pagedList(params, (p) => api.get<Paged<IdentityCheck>>(ID, listQuery(p)))
/** The uploaded ID; each opening is audited. 404 once decided. */
export const identityFile = (id: number) => api.file(`${ID}/${id}/file`)
export const approveIdentity = (id: number) => api.post<unknown>(`${ID}/${id}/approve`)
export const rejectIdentity = (id: number, reason: string) => api.post<unknown>(`${ID}/${id}/reject`, { reason })

export const listProcessors = (params: ListParams) => paging<DataProcessor>(`${P}/processors`, params)
export const createProcessor = (input: ProcessorInput) => api.post<DataProcessor>(`${P}/processors`, input)
export const updateProcessor = (id: number, input: ProcessorInput) => api.patch<DataProcessor>(`${P}/processors/${id}`, input)
export const removeProcessor = (id: number) => api.del<unknown>(`${P}/processors/${id}`)

export const listBackups = (params: ListParams) => paging<BackupRun>(`${P}/backups`, params)
/** Answers when the backup is done; its status says whether it worked. 409 while another runs. */
export const backUpNow = () => request<BackupRun>('POST', `${P}/backups`, { body: {}, timeoutMs: BACKUP_TIMEOUT_MS })
export const backupFile = (id: number) => api.file(`${P}/backups/${id}/file`, undefined, BACKUP_TIMEOUT_MS)

export const listRetained = (params: ListParams) => paging<RetainedAccount>(`${P}/retained-accounts`, params)
/** Audited with the reason. */
export const openRetained = (userId: number, reason: string) => api.post<OpenedAccount>(`${P}/retained-accounts/${userId}/open`, { reason })
