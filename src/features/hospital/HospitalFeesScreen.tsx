'use client'
import { PageHeader, Panel, PersonCell, StatusBadge } from '@/components/data/primitives'
import { SimpleTable, type SimpleColumn } from '@/components/data/simple-table'
import { useResource } from '@/hooks/useResource'
import { rupee } from '@/lib/format'
import { getHospitalFees, type HospitalFees } from '@/services/hospital.service'

const fee = (n: number | null) => (n === null ? <span className="text-ink-400">Not offered</span> : rupee(n))

const columns: SimpleColumn<HospitalFees>[] = [
  { key: 'name', header: 'Doctor', cell: (d) => <PersonCell name={d.name} sub={d.specialty ?? undefined} /> },
  { key: 'qualification', header: 'Qualification', hideBelow: 'lg', cell: (d) => d.qualification ?? '—' },
  { key: 'experience', header: 'Experience', align: 'right', hideBelow: 'lg', cell: (d) => (d.experienceYears === null ? '—' : `${d.experienceYears} years`) },
  { key: 'video', header: 'Video fee', align: 'right', cell: (d) => fee(d.video) },
  { key: 'clinic', header: 'In-clinic fee', align: 'right', cell: (d) => fee(d.clinic) },
  { key: 'followUp', header: 'Follow-up', hideBelow: 'md', cell: (d) => (d.freeFollowUp ? 'Free' : 'Paid') },
  { key: 'commission', header: 'KDC+ commission', align: 'right', hideBelow: 'md', cell: (d) => `${d.commissionPct}%` },
  { key: 'status', header: 'Status', cell: (d) => <StatusBadge status={d.status} /> },
]

/** /hospital/fees: what each approved doctor offers and charges. */
export function HospitalFeesScreen() {
  const res = useResource(getHospitalFees)
  return (
    <>
      <PageHeader title="Doctors & fees" description="What each doctor offers, what patients pay them and KDC+’s commission on new bookings. Doctors set their own fees in the doctor app." />
      <Panel flush>
        <SimpleTable rows={res.data?.rows ?? null} columns={columns} rowKey={(d) => d.code} loading={res.loading} error={res.error} onRetry={res.reload} emptyTitle="No approved doctors yet" emptyBody="Doctors appear here once KDC+ approves them." caption="Doctors’ fees" />
      </Panel>
    </>
  )
}
