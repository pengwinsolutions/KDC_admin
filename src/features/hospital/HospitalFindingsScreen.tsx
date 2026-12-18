'use client'
import { useCallback, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { CheckCircle2, Clock4, MessageSquareReply, Plus, TriangleAlert } from 'lucide-react'
import { DataTable, type Column, type FilterDef } from '@/components/data/data-table'
import { KV, PageHeader, SectionTitle, StatRow, StatTile, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useReloader } from '@/hooks/useReloader'
import { useResource } from '@/hooks/useResource'
import { count, date, dateTime } from '@/lib/format'
import { act } from '@/lib/task'
import { answerFinding, closeFinding, getFindingCounts, listFindings, reopenFinding, type FindingKind, type HospitalFinding } from '@/services/hospital.service'
import { openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'
import type { ListParams } from '@/types'
import { asOptions, CATEGORIES, FINDING_CATEGORY, noteField, openRaiseFinding, SEVERITY } from './findings'

const STEP = { raised: 'Raised', answered: 'Answered', reopened: 'Reopened', closed: 'Closed' }
const STATUS = { open: 'Waiting for an answer', answered: 'Answered, to check', closed: 'Closed' }
const TONE = { open: 'pending', answered: 'info', closed: 'success' } as const
const Status = ({ f }: { f: HospitalFinding }) => <StatusBadge label={f.overdue ? 'Answer overdue' : STATUS[f.status]} tone={f.overdue ? 'danger' : TONE[f.status]} />

const columns: Column<HospitalFinding>[] = [
  { key: 'code', header: 'Number', cell: (f) => <span className="tnum font-medium whitespace-nowrap text-ink-700">{f.code}</span>, csv: (f) => f.code },
  { key: 'doctor', header: 'Doctor', cell: (f) => f.doctor, csv: (f) => f.doctor },
  { key: 'category', header: 'About', cell: (f) => <div>{FINDING_CATEGORY[f.category] ?? f.category}<span className="tnum block text-caption text-ink-500">{f.booking}</span></div>, csv: (f) => FINDING_CATEGORY[f.category] ?? f.category },
  { key: 'booking', header: 'Booking', csvOnly: true, cell: (f) => f.booking, csv: (f) => f.booking ?? '' },
  { key: 'severity', header: 'Priority', hideBelow: 'md', cell: (f) => <StatusBadge {...SEVERITY[f.severity]} />, csv: (f) => SEVERITY[f.severity].label },
  { key: 'raisedAt', header: 'Raised', hideBelow: 'lg', cell: (f) => <span className="whitespace-nowrap">{date(f.raisedAt)}</span>, csv: (f) => dateTime(f.raisedAt) },
  { key: 'dueOn', header: 'Answer by', hideBelow: 'lg', cell: (f) => <span className="whitespace-nowrap">{date(f.dueOn)}</span>, csv: (f) => f.dueOn ?? '' },
  { key: 'status', header: 'Status', cell: (f) => <Status f={f} />, csv: (f) => (f.overdue ? 'Answer overdue' : STATUS[f.status]) },
  { key: 'history', header: 'History', csvOnly: true, cell: () => null, csv: (f) => f.steps.map((s) => `${STEP[s.step]} ${dateTime(s.at)} by ${s.by ?? '—'}: ${s.note}`).join(' | ') },
]
const filtersOf = (kind: FindingKind): FilterDef[] => [
  { key: 'status', label: kind === 'audit' ? 'Findings' : 'Requests', options: asOptions({ unsettled: 'Not closed', ...STATUS, overdue: 'Answer overdue' }) },
  { key: 'severity', label: kind === 'audit' ? 'Severity' : 'Priority', options: asOptions({ high: 'High', medium: 'Medium', low: 'Low' }) },
  { key: 'category', label: 'About', options: asOptions(CATEGORIES[kind]) },
]
const FILTERS = { audit: filtersOf('audit'), business: filtersOf('business') }

const TEXT = {
  audit: { title: 'Audit findings', one: 'finding', raise: 'Raise a finding', raiser: 'Raise what you find. The Doctors team answers, then you check the answer and close it, or send it back.', doctors: 'Questions from the Audit team about your doctors. Answer them, and the Audit team closes them.', emptyRaiser: 'Raise one here, or from a consultation.', emptyDoctors: 'The Audit team hasn’t asked anything.', team: 'audit' },
  business: { title: 'Team requests', one: 'request', raise: 'New request', raiser: 'Ask the Doctors team about a doctor’s hours, availability or fees. They answer, then you close it, or send it back.', doctors: 'What the Business team needs from your doctors. Answer it, and the Business team closes it.', emptyRaiser: 'Send one here, or from an appointment.', emptyDoctors: 'The Business team hasn’t asked anything.', team: 'business' },
}

/** /hospital/findings (Audit team) and /hospital/requests (Business team): they raise, reopen and close; the Doctors team answers. */
export function HospitalFindingsScreen({ kind = 'audit' }: { kind?: FindingKind }) {
  const t = TEXT[kind]
  const raises = can(kind === 'audit' ? 'hospital_audit.view' : 'hospital_business.edit')
  const answers = can('hospital.edit')
  const params = useSearchParams()
  const [signal, reload] = useReloader()
  const [open, setOpen] = useState<HospitalFinding | null>(null)
  const fetcher = useCallback((p: ListParams) => listFindings(kind, raises, p), [kind, raises])
  const loadCounts = useCallback(() => getFindingCounts(kind, raises), [kind, raises])
  const counts = useResource(loadCounts, String(signal))
  const c = counts.data

  const step = (f: HospitalFinding, title: string, label: string, submitLabel: string, done: string, run: (code: string, note: string) => Promise<HospitalFinding>) =>
    openForm<{ note: string }>({
      title,
      description: `${f.code}, ${f.doctor}`,
      fields: [noteField(label, 'Don’t write patients’ names or health details.')],
      submitLabel,
      onSubmit: async ({ note }) => {
        setOpen(await act(() => run(f.code, note), done))
        reload()
      },
    })

  return (
    <>
      <PageHeader
        title={t.title}
        description={raises ? t.raiser : t.doctors}
        actions={raises ? <Button onClick={() => void openRaiseFinding(reload, undefined, kind)}><Plus />{t.raise}</Button> : undefined}
      />
      {counts.error ? null : (
        <StatRow loading={!c} count={3}>
          {c ? (
            <>
              <StatTile label="Waiting for an answer" value={count(c.open)} icon={Clock4} />
              <StatTile label="Answer overdue" value={count(c.overdue)} icon={TriangleAlert} alert={c.overdue > 0} />
              <StatTile label="Answered, to check" value={count(c.answered)} icon={MessageSquareReply} />
            </>
          ) : null}
        </StatRow>
      )}
      <DataTable fetcher={fetcher} columns={columns} rowKey={(f) => f.code} filters={FILTERS[kind]} initialFilters={{ status: params.get('status') ?? '' }} onRowClick={setOpen} reloadSignal={signal} searchPlaceholder={`Search ${t.one}, booking or doctor`} exportName={`hospital-${kind}-${t.one}s`} emptyTitle={`No ${t.one}s`} emptyBody={raises ? t.emptyRaiser : t.emptyDoctors} />
      <Sheet open={Boolean(open)} onOpenChange={(o) => !o && setOpen(null)}>
        {open ? (
          <SheetContent title={FINDING_CATEGORY[open.category] ?? open.category} description={open.code} badge={<Status f={open} />}>
            <div className="space-y-5">
              <KV items={[['Doctor', open.doctor], [kind === 'audit' ? 'Severity' : 'Priority', SEVERITY[open.severity].label], ['Booking', open.booking ? `${open.booking}, ${dateTime(open.scheduledAt)}` : 'Not about one booking'], ['Answer by', date(open.dueOn)]]} />
              <section>
                <SectionTitle>History</SectionTitle>
                <ol className="space-y-4 border-l border-ink-100 pl-4">
                  {open.steps.map((s, i) => (
                    <li key={i}>
                      <p className="text-caption text-ink-500"><span className="font-semibold text-ink-800">{STEP[s.step]}</span> by {s.by ?? 'a former employee'}, {dateTime(s.at)}</p>
                      <p className="mt-1 text-body-sm break-words whitespace-pre-wrap text-ink-800">{s.note}</p>
                    </li>
                  ))}
                </ol>
              </section>
              <div className="flex flex-wrap gap-2">
                {answers && open.status === 'open' ? <Button onClick={() => step(open, `Answer the ${t.one}`, 'What happened and what was done', 'Send answer', `Answer sent to the ${t.team} team`, answerFinding)}><MessageSquareReply />Answer</Button> : null}
                {raises && open.status !== 'closed' ? <Button variant={open.status === 'open' ? 'secondary' : undefined} onClick={() => step(open, `Close the ${t.one}`, 'How it was settled', `Close ${t.one}`, 'Closed', (code, note) => closeFinding(kind, code, note))}><CheckCircle2 />Close {t.one}</Button> : null}
                {raises && open.status !== 'open' ? <Button variant="secondary" onClick={() => step(open, open.status === 'closed' ? `Reopen the ${t.one}` : 'Send it back', 'What is still missing', 'Send back', 'Sent back to the doctors team', (code, note) => reopenFinding(kind, code, note))}>{open.status === 'closed' ? 'Reopen' : 'Send back'}</Button> : null}
              </div>
            </div>
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  )
}
