'use client'
import { useRouter } from 'next/navigation'
import { Ban, CalendarOff, Eye, Pencil, RotateCcw, Send, Star } from 'lucide-react'
import { DataTable, type Column, type FilterDef, type RowAction } from '@/components/data/data-table'
import { PageHeader, PersonCell, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { useReloader } from '@/hooks/useReloader'
import { count, rupee } from '@/lib/format'
import { opts, plainOpts } from '@/lib/options'
import { act } from '@/lib/task'
import { CITIES, SPECIALTIES } from '@/services/reference.service'
import { listDoctors } from '@/services/doctors.service'
import { inviteDoctor } from '@/services/verification.service'
import { confirmAction, openForm } from '@/store/overlay.store'
import { LIVE } from '@/lib/api/config'
import type { Doctor } from '@/types'
import { changeDoctorStatus, editDoctor, suspendDoctor } from './doctor-actions'

/** Built on render: specialties and categories come from the server in live mode. */
const filters = (): FilterDef[] => [
  { key: 'status', label: 'Statuses', options: opts(['active', 'on_leave', 'suspended', 'inactive']) },
  { key: 'specialty', label: 'Specialties', options: plainOpts(SPECIALTIES.map((s) => s.name)) },
  { key: 'city', label: 'Cities', options: plainOpts(CITIES.map((c) => c.city)) },
]

const columns: Column<Doctor>[] = [
  { key: 'name', header: 'Doctor', sortable: true, cell: (d) => <PersonCell name={d.name} sub={d.regNo} />, csv: (d) => d.name },
  { key: 'regNo', header: 'Registration', hideBelow: 'xl', cell: (d) => <span className="tnum text-ink-500">{d.regNo}</span>, csv: (d) => d.regNo },
  { key: 'specialty', header: 'Specialty', sortable: true, hideBelow: 'md', cell: (d) => d.specialty, csv: (d) => d.specialty },
  { key: 'city', header: 'City', sortable: true, hideBelow: 'lg', cell: (d) => d.city, csv: (d) => d.city },
  { key: 'experience', header: 'Exp.', sortable: true, align: 'right', hideBelow: 'lg', cell: (d) => `${d.experience} yrs`, csv: (d) => d.experience },
  { key: 'rating', header: 'Rating', sortable: true, align: 'right', cell: (d) => (d.rating ? <span className="inline-flex items-center gap-1"><Star className="size-3 text-ink-300" />{d.rating.toFixed(1)}</span> : <span className="text-ink-300">New</span>), csv: (d) => d.rating },
  { key: 'consults', header: 'Consults', sortable: true, align: 'right', hideBelow: 'md', cell: (d) => count(d.consults), csv: (d) => d.consults },
  { key: 'fees.video', header: 'Video fee', sortable: true, align: 'right', hideBelow: 'lg', cell: (d) => rupee(d.fees.video), csv: (d) => d.fees.video },
  { key: 'commissionPct', header: 'Comm.', sortable: true, align: 'right', hideBelow: 'xl', cell: (d) => `${d.commissionPct}%`, csv: (d) => d.commissionPct },
  { key: 'status', header: 'Status', sortable: true, cell: (d) => <StatusBadge status={d.status} />, csv: (d) => d.status },
]

export function DoctorsScreen() {
  const router = useRouter()
  const [signal, reload] = useReloader()

  const actions = (d: Doctor): RowAction[] => [
    { label: 'View profile', icon: Eye, onSelect: () => router.push(`/doctors/${d.id}`) },
    { label: 'Edit fees & details', icon: Pencil, onSelect: () => openForm(editDoctor(d, reload)) },
    d.status === 'on_leave' ? { label: 'Mark active', icon: RotateCcw, onSelect: () => changeDoctorStatus(d, 'active', reload) } : { label: 'Mark on leave', icon: CalendarOff, onSelect: () => changeDoctorStatus(d, 'on_leave', reload) },
    d.status === 'suspended' ? { label: 'Reinstate', icon: RotateCcw, onSelect: () => changeDoctorStatus(d, 'active', reload) } : { label: 'Suspend', icon: Ban, destructive: true, onSelect: () => confirmAction(suspendDoctor(d, reload)) },
  ]

  const invite = () =>
    openForm<Parameters<typeof inviteDoctor>[0]>({
      title: 'Invite a doctor',
      description: 'Creates an application in the verification queue, awaiting their documents.',
      fields: [
        { name: 'name', label: 'Full name', required: true, full: true },
        { name: 'email', label: 'Email', type: 'email', required: true },
        { name: 'mobile', label: 'Mobile', type: 'tel', required: true, placeholder: '+91 98765 43210' },
        { name: 'specialty', label: 'Specialty', type: 'select', required: true, options: plainOpts(SPECIALTIES.map((s) => s.name)) },
        { name: 'city', label: 'City', type: 'select', required: true, options: plainOpts(CITIES.map((c) => c.city)) },
        { name: 'council', label: 'State medical council', type: 'select', required: true, options: plainOpts([...new Set(CITIES.map((c) => c.council as string))]) },
        { name: 'regNo', label: 'Registration number', required: true, placeholder: 'TSMC/FMR/12345' },
      ],
      submitLabel: 'Send invite',
      onSubmit: async (v) => {
        await act(() => inviteDoctor(v), LIVE ? 'Doctor invited. They set a password with “Forgot password”, then submit their documents for the verification queue.' : 'Invite sent. Application added to the verification queue.')
      },
    })

  return (
    <>
      <PageHeader title="Doctors" description="Verified doctors, their fees, commission and availability." actions={<><Button variant="secondary" onClick={() => router.push('/doctors/verification')}><Eye />Verification queue</Button><Button onClick={invite}><Send />Invite doctor</Button></>} />
      <DataTable fetcher={listDoctors} columns={columns} rowKey={(d) => d.id} filters={filters()} searchPlaceholder="Search name, registration, hospital" onRowClick={(d) => router.push(`/doctors/${d.id}`)} actions={actions} reloadSignal={signal} defaultSort={{ key: 'consults', dir: 'desc' }} exportName="kdc-doctors" emptyTitle="No doctors yet" />
    </>
  )
}
