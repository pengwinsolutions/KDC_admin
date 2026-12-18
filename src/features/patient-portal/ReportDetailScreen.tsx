'use client'
/**
 * One lab report (the app's Lab report screen): the lab's results with flags, the
 * pathologist's summary, doctors' reviews and the signed files to download. While the
 * lab is still working on it, the app's "Report is being prepared" state.
 */
import Link from 'next/link'
import { useCallback, useState } from 'react'
import { Bell, Download, FileText, FlaskConical, Hourglass, Loader2, Printer, SearchX, ShieldCheck, Stethoscope } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { ApiError, errorText } from '@/lib/api/errors'
import { saveBlob } from '@/lib/api/http'
import { date, dateTime, humanize } from '@/lib/format'
import { cn } from '@/lib/utils'
import { getReport, reportFile } from '@/services/portal/patient'
import { Badge, CardSkeleton, EmptyState, PageHeader, Section, type Tone } from './ui/premium'

const GONE = 'gone' as const
/** A file row whose stored document is missing (or not released yet) comes back 404. */
const FILE_MISSING = 'This report file isn’t available yet. Contact support and we’ll get the lab to send it again.'

const FLAG: Record<string, { label: string; tone: Tone; text: string }> = {
  normal: { label: 'Normal', tone: 'vital', text: 'text-ink-900' },
  borderline: { label: 'Borderline', tone: 'caution', text: 'text-caution-700' },
  high: { label: 'High', tone: 'critical', text: 'text-critical-600' },
  low: { label: 'Low', tone: 'critical', text: 'text-critical-600' },
  critical: { label: 'Critical', tone: 'critical', text: 'text-critical-700' },
}

export function PatientReportDetailScreen({ code }: { code: string }) {
  const fetchOne = useCallback(() => getReport(code).catch((e) => (e instanceof ApiError && e.status === 404 ? GONE : Promise.reject(e))), [code])
  const res = useResource(fetchOne, code)
  const [saving, setSaving] = useState<number | null>(null)
  const r = res.data === GONE ? null : res.data
  if (res.data === GONE)
    return (
      <EmptyState
        icon={<SearchX />}
        title="Report not found"
        body="This report doesn’t exist or isn’t on your account. Check the link, or find it in your lab reports."
        action={<Button asChild className="shadow-cta"><Link href="/my/reports">Lab reports</Link></Button>}
      />
    )
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!r)
    return (
      <div className="space-y-5">
        <div className="h-16 w-72 animate-pulse rounded bg-ink-50" />
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <CardSkeleton rows={6} className="h-80" />
          <CardSkeleton rows={4} />
        </div>
      </div>
    )

  const ready = r.status === 'ready'
  const extra = r as typeof r & { bookingCode?: string | null; version?: number; amendedAt?: string | null }
  const bookingCode = extra.bookingCode ?? null
  const files = [...(r.files ?? [])].sort((a, b) => Number(b.primary) - Number(a.primary))
  const results = r.results ?? []
  const flagged = results.filter((x) => x.flag !== 'normal').length
  const save = async (fileId: number) => {
    if (saving !== null) return
    setSaving(fileId)
    try {
      const { blob, name } = await reportFile(r.code, fileId)
      saveBlob(blob, name ?? `${r.code}-${fileId}.pdf`)
    } catch (e) {
      toast.error(e instanceof ApiError && e.status === 404 ? FILE_MISSING : errorText(e))
    }
    setSaving(null)
  }

  return (
    <div>
      <PageHeader
        title={r.name}
        subtitle={[r.person, r.lab, r.branch, date(r.reportedAt ?? r.collectedAt)].filter(Boolean).join(' · ')}
        back={{ href: '/my/reports', label: 'Lab reports' }}
        badge={<Badge tone={ready ? 'vital' : 'ink'} dot>{ready ? 'Ready' : 'Processing'}</Badge>}
        actions={
          ready ? (
            <>
              <Button variant="secondary" onClick={() => window.print()} className="print:hidden">
                <Printer />
                Print
              </Button>
              {files[0] ? (
                <Button className="shadow-cta print:hidden" onClick={() => void save(files[0].fileId)} disabled={saving !== null}>
                  {saving === files[0].fileId ? <Loader2 className="animate-spin" /> : <Download />}
                  Download report
                </Button>
              ) : null}
            </>
          ) : null
        }
      />

      {!ready ? (
        <div className="mx-auto max-w-xl space-y-5 py-4 text-center">
          <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-brand-50 text-brand-600">
            <Hourglass className="size-8" aria-hidden />
          </span>
          <div>
            <h2 className="font-display text-title-md font-extrabold text-ink-900">Report is being prepared</h2>
            <p className="mt-1 text-body text-ink-500">Your sample is at the lab. A registered pathologist reviews every report before it is released.</p>
          </div>
          <Section className="text-left">
            <div className="flex items-center justify-between text-body-sm">
              <span className="text-ink-500">Sample collected</span>
              <span className="font-semibold text-ink-900">{dateTime(r.collectedAt)}</span>
            </div>
            <div className="mt-4 flex gap-1.5" aria-hidden>
              {[0, 1, 2, 3, 4].map((i) => (
                <span key={i} className={cn('h-1 flex-1 rounded-full', i <= 3 ? 'bg-brand-600' : 'bg-ink-100')} />
              ))}
            </div>
            <p className="mt-2 text-caption text-ink-400">Step 4 of 5 · Processing at {r.lab ?? 'the lab'}</p>
          </Section>
          <div className="flex items-start gap-3 rounded-tile bg-brand-50 p-4 text-left text-body-sm text-brand-800">
            <Bell className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              <span className="block font-semibold">We’ll notify you</span>
              You’ll get a notification and an SMS the moment the report is ready.
            </span>
          </div>
          <Button asChild variant="secondary">
            <Link href={bookingCode ? `/my/lab-tests/bookings/${encodeURIComponent(bookingCode)}` : '/my/lab-tests/bookings'}>Track your booking</Link>
          </Button>
        </div>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
          <div className="min-w-0 space-y-5">
            <Section title="Results" description={results.length ? (flagged ? `${flagged} ${flagged === 1 ? 'value' : 'values'} outside the reference range` : 'All values within the reference range') : undefined} padded={false}>
              {results.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-body-sm">
                    <caption className="sr-only">Results</caption>
                    <thead>
                      <tr className="border-y border-ink-100 bg-ink-50/50 text-left text-micro font-semibold tracking-wide text-ink-400 uppercase">
                        <th className="px-5 py-2.5 sm:px-6">Test</th>
                        <th className="px-3 py-2.5 text-right">Result</th>
                        <th className="hidden px-3 py-2.5 sm:table-cell">Reference range</th>
                        <th className="px-5 py-2.5 text-right sm:px-6">Flag</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ink-100">
                      {results.map((x, i) => {
                        const f = FLAG[x.flag] ?? { label: humanize(x.flag), tone: 'ink' as Tone, text: 'text-ink-900' }
                        return (
                          <tr key={`${x.name}-${i}`} className={cn(x.flag !== 'normal' && 'bg-caution-50/30')}>
                            <td className="px-5 py-3 font-medium text-ink-800 sm:px-6">
                              {x.name}
                              {x.range ? <span className="block text-caption font-normal text-ink-400 sm:hidden">Range {x.range}</span> : null}
                            </td>
                            <td className={cn('tnum px-3 py-3 text-right font-bold', f.text)}>
                              {x.value}
                              {x.unit ? <span className="ml-1 text-caption font-normal text-ink-400">{x.unit}</span> : null}
                            </td>
                            <td className="tnum hidden px-3 py-3 text-ink-500 sm:table-cell">{x.range ?? '—'}</td>
                            <td className="px-5 py-3 text-right sm:px-6">
                              <Badge tone={f.tone}>{f.label}</Badge>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="px-5 pb-6 text-body-sm text-ink-500 sm:px-6">This report is a document: download it to read the lab’s findings.</p>
              )}
            </Section>

            {r.summary || r.pathologist ? (
              <Section title="Pathologist’s summary">
                {r.summary ? <p className="text-body text-ink-700">{r.summary}</p> : null}
                {r.pathologist ? <p className="mt-2 text-caption text-ink-400">Reported by {r.pathologist}</p> : null}
              </Section>
            ) : null}

            {r.reviews?.map((v) => (
              <div key={`${v.doctor.code}-${v.reviewedAt}`} className="flex items-start gap-3 rounded-card bg-brand-50 p-5 text-brand-800">
                <Stethoscope className="mt-0.5 size-5 shrink-0" aria-hidden />
                <div>
                  <p className="font-semibold">
                    Reviewed by {v.doctor.name} <span className="font-normal text-brand-700/70">· {date(v.reviewedAt)}</span>
                  </p>
                  {v.note ? <p className="mt-1 text-body-sm">{v.note}</p> : null}
                </div>
              </div>
            ))}
          </div>

          <aside className="space-y-5 xl:sticky xl:top-20">
            <Section title="About this report">
              <dl className="space-y-2.5 text-body-sm">
                {[
                  ['Report ID', r.code],
                  ['Sample collected', dateTime(r.collectedAt)],
                  ['Reported', dateTime(r.reportedAt)],
                  ...(extra.version && extra.version > 1 ? [['Amended', `${extra.amendedAt ? dateTime(extra.amendedAt) : 'By the lab'} (v${extra.version})`]] : []),
                  ['Lab', [r.lab, r.branch].filter(Boolean).join(', ') || '—'],
                  ['NABL', r.nabl ?? '—'],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="text-ink-500">{k}</dt>
                    <dd className="text-right font-medium text-ink-900">{v}</dd>
                  </div>
                ))}
              </dl>
            </Section>
            {files.length ? (
              <Section title="Report document" padded={false} className="print:hidden">
                <ul className="divide-y divide-ink-100 pb-2">
                  {files.map((f) => (
                    <li key={f.fileId}>
                      <button type="button" onClick={() => void save(f.fileId)} disabled={saving !== null} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-ink-50/60 focus-visible:outline-2 focus-visible:outline-brand-600 disabled:opacity-60 sm:px-6">
                        <span className="grid size-9 shrink-0 place-items-center rounded-tile bg-critical-50 text-critical-600">
                          <FileText className="size-4" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-ink-900">{f.primary ? 'Signed report' : humanize(f.kind || 'Attachment')}</span>
                          <span className="block text-caption text-ink-400">
                            PDF · {f.pages} {f.pages === 1 ? 'page' : 'pages'}
                          </span>
                        </span>
                        {saving === f.fileId ? <Loader2 className="size-4 animate-spin text-ink-400" /> : <Download className="size-4 text-ink-300" aria-hidden />}
                      </button>
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}
            <p className="flex items-start gap-2.5 rounded-tile bg-brand-50 p-4 text-body-sm text-brand-800">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
              This is the original signed report from {r.lab ?? 'the lab'}, stored unaltered. Share it with any doctor, inside KDC+ or outside it.
            </p>
            <Button asChild variant="secondary" className="w-full print:hidden">
              <Link href="/my/lab-tests">
                <FlaskConical />
                Book another test
              </Link>
            </Button>
          </aside>
        </div>
      )}
    </div>
  )
}
