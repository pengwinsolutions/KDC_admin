'use client'
import { useCallback, useMemo } from 'react'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { PageHeader } from '@/components/data/primitives'
import { useResource } from '@/hooks/useResource'
import { date } from '@/lib/format'
import { listHospitalReviews, type HospitalReview } from '@/services/hospital.service'
import { listHospitalDoctors } from '@/services/verification.service'

const columns: Column<HospitalReview>[] = [
  { key: 'doctor', header: 'Doctor', cell: (r) => <span className="font-medium text-ink-800">{r.doctor}</span>, csv: (r) => r.doctor },
  { key: 'rating', header: 'Rating', cell: (r) => <span className={`tnum font-semibold whitespace-nowrap ${r.rating <= 2 ? 'text-critical-700' : 'text-ink-800'}`}>{r.rating} of 5</span>, csv: (r) => r.rating },
  { key: 'note', header: 'Review', className: 'whitespace-normal', cell: (r) => <div className="min-w-56">{r.note ?? <span className="text-ink-400">No comment</span>}{r.tags.length ? <span className="block text-caption text-ink-400">{r.tags.join(' · ')}</span> : null}</div>, csv: (r) => r.note ?? '' },
  { key: 'tags', header: 'Tags', csvOnly: true, cell: (r) => r.tags.join(', '), csv: (r) => r.tags.join(', ') },
  { key: 'at', header: 'Date', hideBelow: 'md', cell: (r) => <span className="whitespace-nowrap">{date(r.at)}</span>, csv: (r) => date(r.at) },
]
const rating: FilterDef = { key: 'rating', label: 'Ratings', options: [5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} of 5` })) }

/** /hospital/reviews: the reviews patients see on the doctors' profiles. */
export function HospitalReviewsScreen() {
  const load = useCallback(() => listHospitalDoctors({ page: 1, pageSize: 1000, filters: { stage: 'approved' } }), [])
  const doctors = useResource(load).data?.rows
  const filters = useMemo<FilterDef[]>(() => [{ key: 'doctor', label: 'Doctors', options: (doctors ?? []).map((d) => ({ value: d.code, label: d.name })) }, rating], [doctors])
  return (
    <>
      <PageHeader title="Patient reviews" description="What patients wrote after a consultation, as shown on the doctor’s profile. Patients aren’t named." />
      <DataTable fetcher={listHospitalReviews} columns={columns} rowKey={(r) => String(r.id)} filters={filters} searchPlaceholder="Search doctor" exportName="hospital-reviews" emptyTitle="No reviews" emptyBody="Reviews appear here after patients rate a consultation." />
    </>
  )
}
