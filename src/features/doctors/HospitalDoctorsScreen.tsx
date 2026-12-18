'use client'
import { useCallback, useState } from 'react'
import { HospitalDoctorSheet } from '@/features/hospital/HospitalDoctorSheet'
import Link from 'next/link'
import { UserPlus } from 'lucide-react'
import { DataTable, type Column } from '@/components/data/data-table'
import { PageHeader, PersonCell, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { date } from '@/lib/format'
import { listHospitalDoctors, type HospitalDoctor } from '@/services/verification.service'
import type { ListParams } from '@/types'

/** What the hospital should know about each application; KDC+ decides them. */
const NEXT: Record<string, string> = {
  submitted: 'KDC+ is checking the documents',
  in_review: 'KDC+ is checking the documents',
  ready: 'Checked; waiting for KDC+ to approve',
}

const person: Column<HospitalDoctor> = { key: 'name', header: 'Doctor', cell: (d) => <PersonCell name={d.name} sub={d.code} />, csv: (d) => d.name }
const specialty: Column<HospitalDoctor> = { key: 'specialty', header: 'Specialty', hideBelow: 'md', cell: (d) => d.specialty ?? '—', csv: (d) => d.specialty ?? '' }
const added: Column<HospitalDoctor> = { key: 'addedAt', header: 'Added', hideBelow: 'lg', cell: (d) => date(d.addedAt), csv: (d) => date(d.addedAt) }
export const nextStep = (d: HospitalDoctor) => d.message ?? (d.missing.length ? `The doctor finishes this in the app: ${d.missing.join('; ')}` : (NEXT[d.verificationStatus] ?? ''))

const COLUMNS: Record<'approved' | 'applications', Column<HospitalDoctor>[]> = {
  // Once approved, their account status says more (active, on leave, suspended).
  approved: [person, specialty, { key: 'status', header: 'Status', cell: (d) => <StatusBadge status={d.status} />, csv: (d) => d.status }, added],
  applications: [
    person,
    specialty,
    { key: 'status', header: 'Status', cell: (d) => <StatusBadge status={d.verificationStatus} />, csv: (d) => d.verificationStatus },
    { key: 'next', header: 'What’s next', className: 'whitespace-normal', cell: (d) => <span className="block min-w-64 text-body-sm text-ink-600">{nextStep(d)}</span>, csv: nextStep },
    added,
  ],
}

/** /hospital (approved doctors) and /hospital/applications (the rest). Only the doctors the hospital's logins added. */
export function HospitalDoctorsScreen({ stage }: { stage: 'approved' | 'applications' }) {
  const [open, setOpen] = useState<HospitalDoctor | null>(null)
  const fetcher = useCallback((p: ListParams) => listHospitalDoctors({ ...p, filters: { ...p.filters, stage } }), [stage])
  const approved = stage === 'approved'
  return (
    <>
      <PageHeader
        title={approved ? 'My doctors' : 'Applications'}
        description={approved ? 'Your hospital’s approved doctors. Open one to see their details, fees and hours.' : 'Doctors you added who aren’t approved yet. KDC+ verifies each one before patients can book them.'}
        actions={<Button asChild><Link href="/hospital/new"><UserPlus />Add doctor</Link></Button>}
      />
      <DataTable
        key={stage} fetcher={fetcher} columns={COLUMNS[stage]} rowKey={(d) => d.code} onRowClick={setOpen} searchPlaceholder="Search name or code" exportName={approved ? 'hospital-doctors' : 'hospital-applications'}
        emptyTitle={approved ? 'No approved doctors yet' : 'No open applications'} emptyBody={approved ? 'Doctors you added appear here once KDC+ approves them.' : 'Add a doctor: name and mobile are enough to start.'}
      />
      <HospitalDoctorSheet doctor={open} onClose={() => setOpen(null)} />
    </>
  )
}
