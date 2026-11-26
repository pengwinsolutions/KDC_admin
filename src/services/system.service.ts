import { api } from '@/lib/api/http'
import { LIVE } from '@/lib/api/config'

/** The database the server runs on. Read-only: the connection is set in the server's environment (.env). */
export interface DatabaseStatus {
  ok: boolean
  host: string
  port: number
  database: string
  user: string
  version: string | null
  latencyMs: number | null
  tables: number | null
  sizeMb: number | null
  migrationsApplied: number | null
  lastMigrationAt: string | null
  checkedAt: string
  error: string | null
}

/** GET /admin/system/database. The demo build has no server, so null. */
export async function getDatabaseStatus(): Promise<DatabaseStatus | null> {
  return LIVE ? api.get<DatabaseStatus>('/admin/system/database') : null
}

/** POST /admin/system/database/test: checks the connection now (recorded in the audit log). */
export async function testDatabase(): Promise<DatabaseStatus | null> {
  return LIVE ? api.post<DatabaseStatus>('/admin/system/database/test') : null
}
