'use client'
import { useCallback } from 'react'
import Link from 'next/link'
import { ArrowUpRight, Download, Printer } from 'lucide-react'
import { ErrorState, SectionTitle } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { useResource } from '@/hooks/useResource'
import { date, humanize } from '@/lib/format'
import { prescriptionPdf, getPrescription, type PrescriptionView } from '@/services/portal/patient'
import { Logo } from '@/components/layout/sidebar'
import { DetailSkeleton, NotFoundView, download } from './common'
import { Badge, PageHeader } from './ui/premium'

const vital = (v: PrescriptionView['vitals'], ...keys: string[]) => {
  for (const k of keys) {
    const x = v?.[k]
    if (x !== null && x !== undefined && x !== '') return String(x)
  }
  return null
}

function followUpLine(f: PrescriptionView['followUp']): string | null {
  if (!f) return null
  if (!f.required) return f.note
  return [f.date ? `Follow-up on ${date(f.date)}` : 'Follow-up advised', f.mode ? `(${f.mode})` : '', f.note ? `· ${f.note}` : ''].filter(Boolean).join(' ')
}

/** The medicine's name with its strength, once ("Folvite 5 mg Tablet" already says 5 mg). */
function withStrength(name: string, strength: string | null) {
  if (!strength) return name
  const flat = (x: string) => x.toLowerCase().replace(/\s+/g, '')
  const amount = /\d+(?:\.\d+)?/.exec(strength)?.[0]
  if (flat(name).includes(flat(strength)) || (amount && new RegExp(`(^|[^\\d.])${amount.replace('.', '\\.')}($|[^\\d.])`).test(name))) return name
  return `${name} ${strength}`
}

/** The prescription as a document, ready to print (the portal's frame hides itself when printing). */
export function PatientPrescriptionDetailScreen({ code }: { code: string }) {
  const fetchOne = useCallback(() => getPrescription(code), [code])
  const res = useResource(fetchOne, code)
  const p = res.data
  if (res.errorStatus === 404) return <NotFoundView title="Prescription not found" body="It may belong to another account, or the link is incomplete." back={{ href: '/my/prescriptions', label: 'All prescriptions' }} />
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!p) return <DetailSkeleton />
  const vitals = ([['BP', vital(p.vitals, 'bp', 'bloodPressure')], ['Pulse', vital(p.vitals, 'pulse')], ['Weight', vital(p.vitals, 'weight', 'weightKg')], ['SpO₂', vital(p.vitals, 'spo2')]] as [string, string | null][]).filter(([, v]) => v)
  const follow = followUpLine(p.followUp)
  const d = p.doctor

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          back={{ href: '/my/prescriptions', label: 'All prescriptions' }}
          title={`Prescription ${p.code}`}
          badge={p.active ? <Badge tone="vital" dot>Active</Badge> : <Badge>Completed</Badge>}
          subtitle={`${d.name} · Issued ${date(p.issuedAt)}${p.validUntil ? ` · Valid until ${date(p.validUntil)}` : ''}`}
          actions={
            <>
              <Button variant="secondary" onClick={() => void download(() => prescriptionPdf(p.code), `Prescription-${p.code}.pdf`)}><Download />Download PDF</Button>
              <Button variant="secondary" onClick={() => window.print()}><Printer />Print</Button>
              {p.active && p.items.length ? (
                <Button asChild className="shadow-cta"><Link href={`/my/pharmacy?rx=${encodeURIComponent(p.code)}`}><ArrowUpRight />Order these medicines</Link></Button>
              ) : null}
            </>
          }
        />
      </div>
      <article className="rounded-card bg-white p-5 shadow-card sm:p-8 print:rounded-none print:p-0 print:shadow-none" aria-label={`Prescription ${p.code}`}>
        <div className="mb-4 hidden items-center justify-between border-b border-ink-100 pb-3 print:flex">
          <Logo />
          <span className="text-caption font-semibold tracking-wide text-ink-500 uppercase">Prescription</span>
        </div>
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-ink-100 pb-4">
          <div>
            <p className="font-display text-title-sm text-ink-900">{d.name}</p>
            <p className="text-body-sm text-ink-600">{[d.qualification, d.specialty].filter(Boolean).join(' · ')}</p>
            {d.regNo ? <p className="text-caption text-ink-500">Reg. no. {d.regNo}{d.council ? `, ${d.council}` : ''}</p> : null}
            {d.clinic ? <p className="text-caption text-ink-500">{d.clinic}</p> : null}
          </div>
          <div className="tnum text-right text-caption text-ink-500">
            <p className="font-medium text-ink-800">{p.code}</p>
            <p>Issued {date(p.issuedAt)}</p>
            {p.validUntil ? <p>Valid until {date(p.validUntil)}</p> : null}
            <p>{p.mode ? humanize(p.mode) : ''}</p>
          </div>
        </header>
        <section className="mt-4 flex flex-wrap gap-x-8 gap-y-1 text-body-sm">
          <p><span className="text-ink-400">Patient </span><span className="font-medium text-ink-800">{p.patient.name ?? '—'}</span></p>
          {p.patient.age != null ? <p><span className="text-ink-400">Age </span>{p.patient.age}</p> : null}
          {p.patient.gender ? <p><span className="text-ink-400">Gender </span>{humanize(p.patient.gender)}</p> : null}
          {vitals.map(([k, v]) => <p key={k}><span className="text-ink-400">{k} </span><span className="tnum">{v}</span></p>)}
        </section>
        {p.diagnosis.length ? (
          <>
            <SectionTitle className="mt-6">Diagnosis</SectionTitle>
            <p className="text-body-sm text-ink-800">{p.diagnosis.join(', ')}</p>
          </>
        ) : null}
        <SectionTitle className="mt-6">Medicines (Rx)</SectionTitle>
        <ol className="divide-y divide-ink-50">
          {p.items.map((i, n) => (
            <li key={n} className="py-2.5 text-body-sm">
              <p className="font-medium text-ink-900">{n + 1}. {withStrength(i.name, i.strength)}</p>
              {i.generic ? <p className="text-caption text-ink-500">{i.generic}</p> : null}
              <p className="text-ink-700">{[i.dosage, i.frequency, i.duration].filter(Boolean).join(' · ')}</p>
              {i.food || i.instructions ? <p className="text-caption text-ink-500">{[i.food, i.instructions].filter(Boolean).join(' · ')}</p> : null}
            </li>
          ))}
        </ol>
        {p.investigations.length ? (
          <>
            <SectionTitle className="mt-6">Tests advised</SectionTitle>
            <ul className="list-disc pl-5 text-body-sm text-ink-800">{p.investigations.map((x) => <li key={x}>{x}</li>)}</ul>
          </>
        ) : null}
        {p.advice.length ? (
          <>
            <SectionTitle className="mt-6">Advice</SectionTitle>
            <ul className="list-disc pl-5 text-body-sm text-ink-800">{p.advice.map((x) => <li key={x}>{x}</li>)}</ul>
          </>
        ) : null}
        {follow ? (
          <>
            <SectionTitle className="mt-6">Follow-up</SectionTitle>
            <p className="text-body-sm text-ink-800">{follow}</p>
          </>
        ) : null}
        <footer className="mt-8 space-y-1 border-t border-ink-100 pt-3 text-caption text-ink-400">
          <p>Issued on KDC+ after a consultation with {d.name}. Booking ID {p.appointmentCode}.</p>
          <p>This is a computer-generated prescription issued through KDC+ and is valid without a physical signature.</p>
        </footer>
      </article>
    </>
  )
}
