'use client'
import { useCallback } from 'react'
import { KV, StatusBadge } from '@/components/data/primitives'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useResource } from '@/hooks/useResource'
import { date, dateTime } from '@/lib/format'
import { getPrescription } from '@/services/consultations.service'

/** Read-only view of an issued or cancelled prescription, for support and clinical review. */
export function PrescriptionSheet({ code, onClose }: { code: string | null; onClose: () => void }) {
  return (
    <Sheet open={Boolean(code)} onOpenChange={(o) => !o && onClose()}>
      {code ? <PrescriptionBody code={code} /> : null}
    </Sheet>
  )
}

function PrescriptionBody({ code }: { code: string }) {
  // A stable fetcher: an inline one is new on every render and would reload the sheet in a loop.
  const fetchRx = useCallback(() => getPrescription(code), [code])
  const rx = useResource(fetchRx, code)
  const p = rx.data
  return (
    <SheetContent title={code} description={p ? `Appointment ${p.appointmentCode}` : 'Prescription'} badge={p ? <StatusBadge status={p.status} /> : undefined}>
      {rx.error ? <p className="text-body-sm text-critical-700">{rx.error}</p> : !p ? <p className="text-body-sm text-ink-400">Loading…</p> : (
        <>
          <KV items={[
            ['Doctor', [p.doctor.name, p.doctor.qualification].filter(Boolean).join(', ')], ['Specialty', p.doctor.specialty ?? '—'], ['Registration', p.doctor.regNo ?? '—'],
            ['Patient', [p.patient.name, p.patient.age !== null ? `${p.patient.age} y` : null, p.patient.gender].filter(Boolean).join(' · ') || '—'],
            ['Issued', dateTime(p.issuedAt)], ['Valid until', date(p.validUntil)],
            ...(p.status === 'cancelled' ? [['Cancelled', `${dateTime(p.cancelledAt)}${p.cancelReason ? ` · ${p.cancelReason}` : ''}`] as [string, string]] : []),
          ]} />
          {p.diagnosis.length ? <Section title="Diagnosis">{p.diagnosis.join(', ')}</Section> : null}
          <Section title="Medicines">
            {p.items.length ? (
              <ul className="space-y-1.5">
                {p.items.map((i, n) => (
                  <li key={n}>
                    <span className="font-medium text-ink-800">{i.name}{i.strength ? ` ${i.strength}` : ''}</span>
                    <span className="block text-caption text-ink-500">{[i.dosage, i.frequency, i.duration, i.food, i.instructions].filter(Boolean).join(' · ')}</span>
                  </li>
                ))}
              </ul>
            ) : 'None'}
          </Section>
          {p.investigations.length ? <Section title="Investigations">{p.investigations.join(', ')}</Section> : null}
          {p.advice.length ? <Section title="Advice">{p.advice.join(' ')}</Section> : null}
        </>
      )}
    </SheetContent>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-4 rounded-chip bg-ink-50 p-3">
      <p className="text-caption text-ink-400">{title}</p>
      <div className="text-body-sm text-ink-800">{children}</div>
    </div>
  )
}
