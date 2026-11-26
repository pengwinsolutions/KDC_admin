'use client'
/**
 * Prescriptions (the app's prescription history): every prescription from a KDC+ consultation,
 * for you and your family; active ones first, reorder the medicines in one tap.
 */
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { ArrowUpRight, FileText, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { date } from '@/lib/format'
import { cn } from '@/lib/utils'
import { listPrescriptions } from '@/services/portal/patient'
import { Avatar, Badge, CardSkeleton, EmptyState, PageHeader } from './ui/premium'

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'past', label: 'Past' },
] as const

export function PatientPrescriptionsScreen() {
  const list = useResource(listPrescriptions)
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all')
  const [person, setPerson] = useState('')
  const [q, setQ] = useState('')
  const all = useMemo(() => (list.data ? [...list.data].sort((a, b) => Number(b.active) - Number(a.active) || (b.issuedAt ?? '').localeCompare(a.issuedAt ?? '')) : null), [list.data])
  const people = [...new Set((all ?? []).map((p) => p.patient.name).filter(Boolean))] as string[]
  const term = q.trim().toLowerCase()
  const rows = (all ?? []).filter(
    (p) =>
      (filter === 'all' || (filter === 'active' ? p.active : !p.active)) &&
      (!person || p.patient.name === person) &&
      (!term || [p.doctor.name, p.doctor.specialty, p.code, ...p.diagnosis, ...p.items.map((i) => i.name)].some((s) => s?.toLowerCase().includes(term))),
  )

  return (
    <>
      <PageHeader title="Prescriptions" subtitle="Prescriptions from your KDC+ consultations, for you and your family." back={{ href: '/my/records', label: 'Health records' }} />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-full bg-white p-1 shadow-tile" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)} className={cn('rounded-full px-3.5 py-1.5 text-body-sm font-semibold', filter === f.id ? 'bg-ink-900 text-white' : 'text-ink-600 hover:bg-ink-50')}>
              {f.label}
            </button>
          ))}
        </div>
        {people.length > 1 ? (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="For">
            {['', ...people].map((n) => (
              <button key={n || 'everyone'} type="button" aria-pressed={person === n} onClick={() => setPerson(n)} className={cn('rounded-full px-3 py-1.5 text-caption font-semibold', person === n ? 'bg-brand-600 text-white' : 'bg-white text-ink-600 shadow-tile hover:bg-ink-50')}>
                {n ? n.split(' ')[0] : 'Everyone'}
              </button>
            ))}
          </div>
        ) : null}
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-300" />
          <Input aria-label="Search prescriptions" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Doctor, medicine, diagnosis" className="h-10 pl-9" />
        </div>
      </div>
      {list.error ? (
        <EmptyState icon={<FileText />} title="Couldn’t load your prescriptions" body={list.error} action={<Button onClick={list.reload}>Try again</Button>} />
      ) : !all ? (
        <div className="grid gap-4 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <CardSkeleton key={i} rows={3} />)}</div>
      ) : all.length === 0 ? (
        <EmptyState icon={<FileText />} title="No prescriptions yet" body="Prescriptions appear here after a consultation." action={<Button asChild className="shadow-cta"><Link href="/my/doctors">Book a doctor</Link></Button>} />
      ) : rows.length === 0 ? (
        <EmptyState icon={<Search />} title="No matching prescriptions" body="Try another filter or search." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {rows.map((p) => (
            <article key={p.code} className="group flex min-w-0 flex-col rounded-tile bg-white shadow-tile transition-all hover:-translate-y-0.5 hover:shadow-card">
              <Link href={`/my/prescriptions/${encodeURIComponent(p.code)}`} className="flex-1 p-5">
                <div className="flex items-start gap-3">
                  <Avatar name={p.doctor.name} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-body font-bold text-ink-900 group-hover:text-brand-700">{p.doctor.name}</p>
                    <p className="truncate text-body-sm text-ink-500">{[p.doctor.specialty, date(p.issuedAt)].filter(Boolean).join(' · ')}</p>
                  </div>
                  {p.active ? <Badge tone="vital" dot>Active</Badge> : <Badge>Completed</Badge>}
                </div>
                {p.diagnosis.length ? <p className="mt-3 truncate text-body-sm text-ink-700">{p.diagnosis.join(', ')}</p> : null}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {p.items.slice(0, 4).map((i) => <span key={i.name} className="rounded-full bg-ink-50 px-2.5 py-0.5 text-caption font-medium text-ink-700">{i.name}</span>)}
                  {p.items.length > 4 ? <span className="px-1 text-caption text-ink-400">+{p.items.length - 4} more</span> : null}
                </div>
                <p className="tnum mt-3 text-caption text-ink-400">{p.code}{p.patient.name ? ` · For ${p.patient.name}` : ''}{p.validUntil ? ` · Valid until ${date(p.validUntil)}` : ''}</p>
              </Link>
              {p.active && p.items.length ? (
                <Link href={`/my/pharmacy?rx=${encodeURIComponent(p.code)}`} className="flex items-center justify-between rounded-b-tile border-t border-ink-50 bg-brand-50/60 px-5 py-2.5 text-body-sm font-semibold text-brand-700 hover:bg-brand-50">
                  Reorder these medicines <ArrowUpRight className="size-4" />
                </Link>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </>
  )
}
