'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { CheckCircle2, ScanSearch, XCircle } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { plainOpts } from '@/lib/options'
import { CITIES, SPECIALTIES } from '@/services/reference.service'
import { PageHeader, PersonCell, StatusBadge } from '@/components/data/primitives'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useReloader } from '@/hooks/useReloader'
import { dateTime } from '@/lib/format'
import { listDecisions } from '@/services/verification.service'
import { can } from '@/store/session.store'
import type { DoctorApplication } from '@/types'
import { DecisionDialog } from './DecisionDialog'

/** Built on render: specialties and categories come from the server in live mode. */
const filters = (): FilterDef[] => [
  { key: 'specialty', label: 'Specialties', options: plainOpts(SPECIALTIES.map((s) => s.name)) },
  { key: 'city', label: 'Cities', options: plainOpts(CITIES.map((c) => c.city)) },
]

export function ApprovalsScreen() {
  const router = useRouter()
  const [signal, reload] = useReloader()
  const [decision, setDecision] = useState<{ app: DoctorApplication; outcome: 'approved' | 'rejected' } | null>(null)

  const base: Column<DoctorApplication>[] = [
    { key: 'name', header: 'Applicant', sortable: true, cell: (a) => <PersonCell name={a.name} sub={a.doctorCode ?? a.id} />, csv: (a) => a.name },
    { key: 'specialty', header: 'Specialty', sortable: true, hideBelow: 'md', cell: (a) => a.specialty, csv: (a) => a.specialty },
    { key: 'regNo', header: 'Registration', hideBelow: 'lg', cell: (a) => <span className="tnum text-ink-500">{a.regNo}</span>, csv: (a) => a.regNo },
    { key: 'city', header: 'City', sortable: true, hideBelow: 'lg', cell: (a) => a.city, csv: (a) => a.city },
    { key: 'reviewer', header: 'Reviewer', hideBelow: 'xl', cell: (a) => a.reviewer ?? <span className="text-ink-300">Unassigned</span>, csv: (a) => a.reviewer ?? '' },
    { key: 'status', header: 'Status', sortable: true, cell: (a) => <StatusBadge status={a.status} />, csv: (a) => a.status },
  ]
  const decided: Column<DoctorApplication>[] = [
    ...base.slice(0, 3),
    { key: 'decision.reason', header: 'Reason', hideBelow: 'lg', cell: (a) => <span className="line-clamp-2 block min-w-[150px]" title={a.decision?.reason}>{a.decision?.reason}</span>, csv: (a) => a.decision?.reason ?? '' },
    { key: 'decision.by', header: 'Decided by', hideBelow: 'lg', cell: (a) => a.decision?.by, csv: (a) => a.decision?.by ?? '' },
    { key: 'decision.at', header: 'Decided', sortable: true, cell: (a) => <span className="whitespace-nowrap">{dateTime(a.decision?.at)}</span>, csv: (a) => dateTime(a.decision?.at) },
    base[5],
  ]

  const pendingActions = (a: DoctorApplication): RowAction[] => [
    { label: 'Open review', icon: ScanSearch, onSelect: () => router.push(`/doctors/verification/${a.id}`) },
    // Decisions are verification.approve's (POST /admin/verifications/:id/decision).
    ...(can('verification.approve') ? [
      { label: 'Approve', icon: CheckCircle2, onSelect: () => setDecision({ app: a, outcome: 'approved' as const }) },
      { label: 'Reject', icon: XCircle, destructive: true, onSelect: () => setDecision({ app: a, outcome: 'rejected' as const }) },
    ] : []),
  ]
  const open = (a: DoctorApplication) => router.push(`/doctors/verification/${a.id}`)
  const table = (status: string, columns: Column<DoctorApplication>[], actions?: (a: DoctorApplication) => RowAction[]) => (
    <DataTable fetcher={listDecisions} columns={columns} rowKey={(a) => a.id} filters={filters()} fixedFilters={{ status }} searchPlaceholder="Search name, ID, registration" onRowClick={open} actions={actions} reloadSignal={signal} exportName={`kdc-applications-${status}`} emptyTitle={status === 'ready' ? 'Nothing awaiting a decision' : `No ${status} applications`} defaultSort={status === 'ready' ? { key: 'name', dir: 'asc' } : { key: 'decision.at', dir: 'desc' }} />
  )

  return (
    <>
      <PageHeader title="Doctor approvals" description="Applications with every check complete, and the record of past decisions." />
      <Tabs defaultValue="ready">
        <TabsList>
          <TabsTrigger value="ready">Awaiting decision</TabsTrigger>
          <TabsTrigger value="approved">Approved</TabsTrigger>
          <TabsTrigger value="rejected">Rejected</TabsTrigger>
        </TabsList>
        <TabsContent value="ready">{table('ready', base, pendingActions)}</TabsContent>
        <TabsContent value="approved">{table('approved', decided)}</TabsContent>
        <TabsContent value="rejected">{table('rejected', decided)}</TabsContent>
      </Tabs>
      {decision ? <DecisionDialog app={decision.app} outcome={decision.outcome} onClose={() => setDecision(null)} onDecided={reload} /> : null}
    </>
  )
}
