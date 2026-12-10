'use client'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { PageHeader } from '@/components/data/primitives'
import { useResource } from '@/hooks/useResource'
import { LIVE } from '@/lib/api/config'
import { dateTime } from '@/lib/format'
import { listAudit, listAuditActors } from '@/services/settings.service'
import type { AuditEntry } from '@/types'

// The Actors filter needs admin_users.view (live); without it the filter isn't offered.
const auditFilters = (actors: { value: string; label: string }[]): FilterDef[] => (actors.length ? [{ key: 'actor', label: 'Actors', options: actors }] : [])
const auditColumns: Column<AuditEntry>[] = [
  { key: 'at', header: 'When', sortable: true, cell: (a) => <span className="whitespace-nowrap">{dateTime(a.at)}</span>, csv: (a) => dateTime(a.at) },
  { key: 'actor', header: 'Who', sortable: !LIVE, cell: (a) => a.actor, csv: (a) => a.actor },
  { key: 'action', header: 'Action', sortable: !LIVE, cell: (a) => <span className="line-clamp-1">{a.action}</span>, csv: (a) => a.action },
  { key: 'entity', header: 'Record', hideBelow: 'md', cell: (a) => <span className="tnum text-ink-500">{a.entity}</span>, csv: (a) => a.entity },
]

/** The audit log table (GET /admin/audit-logs, audit_logs.view): in Settings and on its own page. */
export function AuditLogTable() {
  const actors = useResource(listAuditActors)
  return <DataTable fetcher={listAudit} columns={auditColumns} rowKey={(a) => a.id} filters={auditFilters(actors.data ?? [])} searchPlaceholder="Search action or record" defaultSort={{ key: 'at', dir: 'desc' }} exportName="kdc-audit-log" emptyTitle="No audit entries" />
}

/** /audit-log: for admins with audit_logs.view, who may not have settings.view (and so no Settings page). */
export function AuditLogScreen() {
  return (
    <>
      <PageHeader title="Audit log" description="Who changed what, and when." />
      <AuditLogTable />
    </>
  )
}
