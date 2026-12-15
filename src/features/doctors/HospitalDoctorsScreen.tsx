'use client'
import { useCallback, useState } from 'react'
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
  approved: 'Approved. Patients can book once their schedule is set',
}

const columns: Column<HospitalDoctor>[] = [
  { key: 'name', header: 'Doctor', cell: (d) => <PersonCell name={d.name} sub={d.code} /> },
  { key: 'specialty', header: 'Specialty', hideBelow: 'md', cell: (d) => d.specialty ?? '—' },
  // Once approved, their account status says more (active, on leave, suspended).
  { key: 'status', header: 'Status', cell: (d) => <StatusBadge status={d.verificationStatus === 'approved' ? d.status : d.verificationStatus} /> },
  { key: 'next', header: 'What’s next', className: 'whitespace-normal', cell: (d) => <span className="block min-w-64 text-body-sm text-ink-600">{d.message ?? (d.missing.length ? `The doctor finishes this in the app: ${d.missing.join('; ')}` : NEXT[d.verificationStatus] ?? '')}</span> },
  { key: 'addedAt', header: 'Added', hideBelow: 'lg', cell: (d) => date(d.addedAt) },
]

/** /hospital: a hospital login's home. Only the doctors it added. */
export function HospitalDoctorsScreen() {
  const [hospital, setHospital] = useState('')
  const fetcher = useCallback(async (p: ListParams) => {
    const page = await listHospitalDoctors(p)
    setHospital(page.hospital)
    return page
  }, [])
  return (
    <>
      <PageHeader title="My doctors" description={`Doctors you added${hospital ? ` for ${hospital}` : ''}. KDC+ verifies each one before patients can book them.`} actions={<Button asChild><Link href="/hospital/new"><UserPlus />Add doctor</Link></Button>} />
      <DataTable fetcher={fetcher} columns={columns} rowKey={(d) => d.code} searchPlaceholder="Search name or code" emptyTitle="No doctors yet" emptyBody="Add your first doctor: name and mobile are enough to start." />
    </>
  )
}
