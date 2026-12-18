'use client'
/**
 * Lab reports (the app's "Lab reports" collection): search (on the server), the app's
 * filters and the person, all in the URL; grouped by month, 50 at a time with "Show more";
 * processing reports say they're on the way and link to their booking.
 */
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ChevronRight, FileText, FlaskConical, Hourglass, ScanLine, Search, ShieldCheck } from 'lucide-react'
import { ErrorState } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { date } from '@/lib/format'
import { cn } from '@/lib/utils'
import { listMembers } from '@/services/portal/patient'
import { pageReports, type LabReportRow, type ReportFilter } from '@/services/portal/patient-labs'
import { Badge, EmptyState, PageHeader } from './ui/premium'

const FILTERS: { id: string; label: string; server: ReportFilter }[] = [
  { id: 'all', label: 'All', server: 'all' },
  { id: 'blood', label: 'Blood tests', server: 'blood' },
  { id: 'imaging', label: 'Imaging', server: 'imaging' },
  { id: 'attention', label: 'Needs attention', server: 'attention' },
  { id: 'year', label: 'This year', server: 'all' },
]
const chip = (on: boolean) => cn('h-8 shrink-0 rounded-full px-3.5 text-body-sm font-medium ring-1 ring-inset transition-colors focus-visible:outline-2 focus-visible:outline-brand-600', on ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink-600 ring-ink-100 hover:bg-ink-50')

const monthFmt = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })
const yearFmt = new Intl.DateTimeFormat('en-IN', { year: 'numeric', timeZone: 'Asia/Kolkata' })
const when = (r: LabReportRow) => r.reportedAt ?? r.collectedAt
const PAGE = 50

export function PatientReportsScreen() {
  const router = useRouter()
  const path = usePathname()
  const params = useSearchParams()
  const q = params.get('q') ?? ''
  const filter = FILTERS.find((f) => f.id === params.get('filter')) ?? FILTERS[0]
  const member = Number(params.get('member')) || undefined
  const [text, setText] = useState(q)

  const setParam = useCallback(
    (next: Record<string, string>) => {
      const p = new URLSearchParams(params.toString())
      for (const [k, v] of Object.entries(next)) if (v && v !== 'all') p.set(k, v); else p.delete(k)
      const s = p.toString()
      router.replace(s ? `${path}?${s}` : path, { scroll: false })
    },
    [params, path, router],
  )
  useEffect(() => {
    if (text.trim() === q) return
    const t = setTimeout(() => setParam({ q: text.trim() }), 250)
    return () => clearTimeout(t)
  }, [text, q, setParam])

  const members = useResource(listMembers)
  // Pages 1…n of the server's list for this search; "Show more" asks for one more page.
  const listKey = `${filter.server}|${member ?? ''}|${q}`
  const [more, setMore] = useState<{ key: string; pages: number }>({ key: listKey, pages: 1 })
  const pages = more.key === listKey ? more.pages : 1
  const fetcher = useCallback(async () => {
    const all = await Promise.all(Array.from({ length: pages }, (_, i) => pageReports({ filter: filter.server, memberId: member, text: q, page: i + 1, limit: PAGE })))
    return { rows: all.flatMap((p) => p.rows), total: all[0]?.total ?? 0 }
  }, [filter.server, member, q, pages])
  const res = useResource(fetcher, `${listKey}|${pages}`)
  const rows = res.data?.rows ?? null

  const visible = useMemo(() => {
    const thisYear = yearFmt.format(new Date())
    return (rows ?? []).filter((r) => (filter.id === 'year' ? Boolean(when(r)) && yearFmt.format(new Date(when(r)!)) === thisYear : true))
  }, [rows, filter.id])
  const months = useMemo(() => {
    const out: { month: string; rows: LabReportRow[] }[] = []
    for (const r of visible) {
      const m = when(r) ? monthFmt.format(new Date(when(r)!)) : 'Awaiting collection'
      const g = out.find((x) => x.month === m)
      if (g) g.rows.push(r)
      else out.push({ month: m, rows: [r] })
    }
    return out
  }, [visible])
  const nameOf = (id: number | null) => members.data?.find((m) => m.id === id)
  const processing = visible.filter((r) => r.status !== 'ready').length

  return (
    <div>
      <PageHeader title="Lab reports" subtitle={res.data ? `${res.data.total} ${res.data.total === 1 ? 'report' : 'reports'}${processing ? ` · ${processing} processing` : ''}` : 'Results of tests booked with KDC+.'} actions={<Button asChild variant="secondary"><Link href="/my/lab-tests">Book a test</Link></Button>} />

      <div className="space-y-4 rounded-card bg-white p-5 shadow-card">
        <label className="relative block">
          <span className="sr-only">Search reports</span>
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by test or lab" className="h-11 w-full rounded-ctl bg-ink-50/60 pr-3 pl-10 text-body text-ink-900 ring-1 ring-ink-100 outline-none ring-inset placeholder:text-ink-300 focus:bg-white focus:ring-2 focus:ring-brand-500" />
        </label>
        <div className="flex gap-2 overflow-x-auto pb-0.5" role="group" aria-label="Filters">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" aria-pressed={filter.id === f.id} className={chip(filter.id === f.id)} onClick={() => setParam({ filter: f.id })}>
              {f.label}
            </button>
          ))}
        </div>
        {members.data && members.data.length > 1 ? (
          <div className="flex gap-2 overflow-x-auto pb-0.5" role="group" aria-label="Person">
            <button type="button" aria-pressed={!member} className={chip(!member)} onClick={() => setParam({ member: '' })}>
              Everyone
            </button>
            {members.data.map((m) => (
              <button key={m.id} type="button" aria-pressed={member === m.id} className={chip(member === m.id)} onClick={() => setParam({ member: String(m.id) })}>
                {m.isSelf ? `${m.name} (you)` : m.name}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="mt-5 space-y-6" aria-busy={res.loading}>
        {res.error ? (
          <ErrorState message={res.error} onRetry={res.reload} />
        ) : !res.data || (res.loading && pages === 1) ? (
          <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-[92px] animate-pulse rounded-tile bg-white shadow-tile" />)}</div>
        ) : !months.length ? (
          <EmptyState
            icon={<FlaskConical />}
            title={q || filter.id !== 'all' || member ? 'No reports match' : 'No reports yet'}
            body={q || filter.id !== 'all' || member ? 'Try another search or filter.' : 'Reports of tests booked with KDC+ arrive here automatically.'}
            action={q || filter.id !== 'all' || member ? <Button variant="secondary" onClick={() => { setText(''); router.replace(path) }}>Clear filters</Button> : <Button asChild className="shadow-cta"><Link href="/my/lab-tests">Book a test</Link></Button>}
          />
        ) : (
          months.map((g) => (
            <section key={g.month}>
              <h2 className="mb-2 text-micro font-semibold tracking-wide text-ink-400 uppercase">{g.month}</h2>
              <ul className="space-y-3">
                {g.rows.map((r) => {
                  const ready = r.status === 'ready'
                  const who = nameOf(r.memberId)
                  return (
                    <li key={r.code}>
                      <Link href={`/my/reports/${encodeURIComponent(r.code)}`} className="group flex items-center gap-4 rounded-tile bg-white p-5 shadow-tile transition-all hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-2 focus-visible:outline-brand-600">
                        <span className={cn('grid size-11 shrink-0 place-items-center rounded-tile', ready ? 'bg-vital-50 text-vital-600' : 'bg-ink-50 text-ink-400')} aria-hidden>
                          {!ready ? <Hourglass className="size-5" /> : r.category === 'imaging' ? <ScanLine className="size-5" /> : <FlaskConical className="size-5" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-display text-body font-bold text-ink-900">{r.name}</p>
                            <Badge tone={ready ? 'vital' : 'ink'} dot>{ready ? 'Ready' : 'Processing'}</Badge>
                          </div>
                          <p className="mt-0.5 truncate text-caption text-ink-500">{[r.person ?? (who && !who.isSelf ? who.name : null), r.lab, date(when(r))].filter(Boolean).join(' · ')}</p>
                          <div className="mt-1.5 flex flex-wrap gap-x-3 text-caption">
                            {ready ? (
                              <>
                                {r.pages ? <span className="inline-flex items-center gap-1 text-ink-500"><FileText className="size-3.5" />PDF · {r.pages} {r.pages === 1 ? 'page' : 'pages'}</span> : null}
                                {r.flagged > 0 ? <span className="inline-flex items-center gap-1 font-semibold text-caution-700"><AlertTriangle className="size-3.5" />{r.flagged} {r.flagged === 1 ? 'value' : 'values'} to review</span> : r.params > 0 ? <span className="text-vital-700">All values in range</span> : null}
                              </>
                            ) : (
                              <span className="text-ink-400">We’ll notify you when it’s ready</span>
                            )}
                          </div>
                        </div>
                        <ChevronRight className="size-4 shrink-0 text-ink-300 transition-transform group-hover:translate-x-0.5" aria-hidden />
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))
        )}
        {rows && res.data && rows.length < res.data.total ? (
          <div className="flex justify-center">
            <Button variant="secondary" disabled={res.loading} onClick={() => setMore({ key: listKey, pages: pages + 1 })}>
              {res.loading ? 'Loading…' : `Show more (${res.data.total - rows.length} more)`}
            </Button>
          </div>
        ) : null}
        {rows?.length ? (
          <p className="flex items-start gap-2.5 rounded-tile bg-white p-4 text-body-sm text-ink-600 shadow-tile">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
            Reports booked through KDC+ arrive here automatically.
          </p>
        ) : null}
      </div>
    </div>
  )
}
