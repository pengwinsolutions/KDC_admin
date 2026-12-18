'use client'
import { useCallback } from 'react'
import { ErrorState, KV, SectionTitle, StatusBadge } from '@/components/data/primitives'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { count, date, rupee } from '@/lib/format'
import { getHospitalDoctor } from '@/services/hospital.service'
import type { HospitalDoctor } from '@/services/verification.service'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** Monday first, as clinics plan their week. */
const ORDER = [1, 2, 3, 4, 5, 6, 0]

/** Everything the hospital may see of one of its doctors. */
export function HospitalDoctorSheet({ doctor, onClose }: { doctor: HospitalDoctor | null; onClose: () => void }) {
  return (
    <Sheet open={Boolean(doctor)} onOpenChange={(o) => !o && onClose()}>
      {doctor ? (
        <SheetContent title={doctor.name} description={doctor.code} badge={<StatusBadge status={doctor.verificationStatus === 'approved' ? doctor.status : doctor.verificationStatus} />}>
          <Detail code={doctor.code} />
        </SheetContent>
      ) : null}
    </Sheet>
  )
}

function Detail({ code }: { code: string }) {
  const fetcher = useCallback(() => getHospitalDoctor(code), [code])
  const res = useResource(fetcher, code)
  const d = res.data
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!d) return <div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
  const s = d.last30Days
  return (
    <div className="space-y-5">
      <section>
        <SectionTitle>Registration</SectionTitle>
        <KV items={[
          ['Specialty', d.specialty ?? '—'], ['Qualification', d.qualification ?? '—'], ['Experience', d.experienceYears === null ? '—' : `${d.experienceYears} years`], ['Registration number', d.regNo ?? '—'],
          ['Mobile', d.mobile ?? '—'], ['Email', d.email ?? '—'], ['Languages', d.languages.join(', ') || '—'], ['Clinic', d.clinic ?? '—'],
          ['Video fee', d.fees.video === null ? 'Not offered' : rupee(d.fees.video)], ['In-clinic fee', d.fees.clinic === null ? 'Not offered' : rupee(d.fees.clinic)],
        ]} />
      </section>
      <section>
        <SectionTitle>Last 30 days</SectionTitle>
        <KV items={[
          ['Completed consultations', count(s.completed)], ['Average length', s.avgDurationMinutes === null ? '—' : `${s.avgDurationMinutes} min`],
          ['Cancelled', count(s.cancelled)], ['No-shows', count(s.noShows)], ['Rating', d.rating.count ? `${d.rating.average} from ${count(d.rating.count)} reviews` : 'No reviews yet'],
        ]} />
      </section>
      <section>
        <SectionTitle>{`Working hours (${d.weeklyHours} a week)`}</SectionTitle>
        <KV items={ORDER.map((w) => [DAYS[w], d.days[w].sessions.map((x) => `${x.from}–${x.to}`).join(', ') || 'Off'])} />
        <p className="mt-3 text-caption text-ink-500">{d.onDuty ? 'On duty now.' : 'Off duty now.'}</p>
      </section>
      {d.timeOff.length ? (
        <section>
          <SectionTitle>Time off</SectionTitle>
          <ul className="space-y-1 text-body-sm text-ink-800">
            {d.timeOff.map((b, i) => <li key={i}>{b.fromDate === b.toDate ? date(b.fromDate) : `${date(b.fromDate)} to ${date(b.toDate)}`}{b.allDay ? '' : `, ${b.startTime}–${b.endTime}`}</li>)}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
