'use client'
import { useRouter } from 'next/navigation'
import { Ban, Bell, Eye, Pencil, Plus, RotateCcw } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader, PersonCell, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { useReloader } from '@/hooks/useReloader'
import { date, count } from '@/lib/format'
import { opts, plainOpts } from '@/lib/options'
import { CITIES } from '@/services/reference.service'
import { listPatients } from '@/services/patients.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import type { Patient } from '@/types'
import { patientToInitial, suspendPatient, reactivatePatient, sendPatientNotification, savePatient } from './patient-actions'

const filters: FilterDef[] = [
  { key: 'status', label: 'Statuses', options: opts(['active', 'inactive', 'suspended']) },
  { key: 'gender', label: 'Genders', options: plainOpts(['Male', 'Female']) },
  { key: 'city', label: 'Cities', options: plainOpts([...CITIES.map((c) => c.city), 'Secunderabad', 'Kompally', 'Madhapur', 'Gachibowli', 'Banjara Hills', 'Kukatpally']) },
  { key: 'membership', label: 'Memberships', options: [{ value: 'member', label: 'KDC+ Plus member' }, { value: 'none', label: 'Not a member' }] },
]

const columns: Column<Patient>[] = [
  { key: 'name', header: 'Patient', sortable: true, cell: (p) => <PersonCell name={p.name} sub={p.id} gold={p.isMember} />, csv: (p) => p.name },
  { key: 'id', header: 'Patient ID', hideBelow: 'xl', cell: (p) => <span className="tnum text-ink-500">{p.id}</span>, csv: (p) => p.id },
  { key: 'mobile', header: 'Mobile', hideBelow: 'lg', cell: (p) => <span className="tnum whitespace-nowrap">{p.mobile}</span>, csv: (p) => p.mobile },
  { key: 'city', header: 'City', sortable: true, hideBelow: 'md', cell: (p) => p.city, csv: (p) => p.city },
  { key: 'age', header: 'Age', sortable: true, align: 'right', hideBelow: 'lg', cell: (p) => p.age, csv: (p) => p.age },
  { key: 'consults', header: 'Consults', sortable: true, align: 'right', cell: (p) => count(p.consults), csv: (p) => p.consults },
  { key: 'lastActiveAt', header: 'Last active', sortable: true, hideBelow: 'md', cell: (p) => <span className="whitespace-nowrap">{date(p.lastActiveAt)}</span>, csv: (p) => date(p.lastActiveAt) },
  { key: 'membership', header: 'Plan', hideBelow: 'lg', cell: (p) => (p.isMember ? <StatusBadge label="KDC+ Plus" tone="gold" /> : <span className="text-ink-300">—</span>), csv: (p) => (p.isMember ? 'Member' : '') },
  { key: 'status', header: 'Status', sortable: true, cell: (p) => <StatusBadge status={p.status} />, csv: (p) => p.status },
]

export function PatientsScreen() {
  const router = useRouter()
  const [signal, reload] = useReloader()

  const actions = (p: Patient): RowAction[] => [
    { label: 'View profile', icon: Eye, onSelect: () => router.push(`/patients/${p.id}`) },
    { label: 'Edit details', icon: Pencil, onSelect: () => openForm(savePatient(p, patientToInitial(p), reload)) },
    { label: 'Send notification', icon: Bell, onSelect: () => openForm(sendPatientNotification(p)) },
    p.status === 'suspended'
      ? { label: 'Reactivate', icon: RotateCcw, onSelect: () => reactivatePatient(p, reload) }
      : { label: 'Suspend', icon: Ban, destructive: true, onSelect: () => confirmAction(suspendPatient(p, reload)) },
  ]

  return (
    <>
      <PageHeader
        title="Patients"
        description="Every registered patient on KDC+."
        actions={<Button onClick={() => openForm(savePatient(null, {}, reload))}><Plus />Add patient</Button>}
      />
      <DataTable
        fetcher={listPatients}
        columns={columns}
        rowKey={(p) => p.id}
        filters={filters}
        searchPlaceholder="Search name, ID, mobile, email"
        onRowClick={(p) => router.push(`/patients/${p.id}`)}
        actions={actions}
        reloadSignal={signal}
        defaultSort={{ key: 'lastActiveAt', dir: 'desc' }}
        exportName="kdc-patients"
        emptyTitle="No patients yet"
        emptyBody="Patients appear here after they sign up in the app."
      />
    </>
  )
}
