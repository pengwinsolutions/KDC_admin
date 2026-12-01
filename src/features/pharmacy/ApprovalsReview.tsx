'use client'
import Link from 'next/link'
import { BadgeCheck, CalendarClock, Eye, FileCheck2, FilePen, FileText, Landmark, Receipt, ShieldCheck, Store, UserRound, Utensils, XCircle, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { date, dateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { documentFile, type DocType, type PharmacyDocument } from '@/services/pharmacy-partner.service'
import { DocumentChip, openFile, rejectDocumentAction, verifyDocumentAction } from './partner/shared'

/* ------------------------------------------------------------ Summary tiles */

export interface QueueTile<K extends string> {
  key: K
  label: string
  hint: string
  count: number | null
  Icon: LucideIcon
  tone: 'brand' | 'caution' | 'critical'
}

const TONE = {
  brand: { icon: 'bg-brand-50 text-brand-600', ring: 'ring-brand-500', count: 'text-brand-700' },
  caution: { icon: 'bg-caution-50 text-caution-700', ring: 'ring-caution-500', count: 'text-caution-700' },
  critical: { icon: 'bg-critical-50 text-critical-600', ring: 'ring-critical-500', count: 'text-critical-700' },
} as const

/** The approval queues as summary cards: what is waiting in each, and which one is open (a tab list). */
export function QueueTiles<K extends string>({ tiles, value, onChange }: { tiles: QueueTile<K>[]; value: K; onChange: (k: K) => void }) {
  return (
    <div role="tablist" aria-label="Approval queue" className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
      {tiles.map((t) => {
        const on = t.key === value
        const tone = TONE[t.tone]
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.key)}
            className={cn(
              'group relative flex items-center gap-3.5 overflow-hidden rounded-card bg-white p-4 text-left shadow-tile transition-all',
              on ? `ring-2 ${tone.ring} shadow-card` : 'ring-1 ring-ink-100 hover:-translate-y-0.5 hover:shadow-card',
            )}
          >
            <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-tile', tone.icon)}>
              <t.Icon className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-body-sm font-semibold text-ink-900">{t.label}</span>
              <span className="block truncate text-caption text-ink-500">{t.hint}</span>
            </span>
            <span className={cn('tnum font-display text-[28px] font-extrabold leading-none', t.count ? tone.count : 'text-ink-300')}>{t.count ?? '–'}</span>
          </button>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------- Document review card */

const DOC_ICON: Record<DocType, LucideIcon> = {
  drug_licence_20b: ShieldCheck,
  drug_licence_21b: ShieldCheck,
  gst_certificate: Receipt,
  pharmacist_registration: UserRound,
  fssai: Utensils,
  trade_licence: Landmark,
  other: FileText,
}

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

/** One compliance document to review: what it is, whose, its number and dates, the file, and the decision. */
export function DocumentReviewCard({ doc: d, approve, done }: { doc: PharmacyDocument; approve: boolean; done: () => void }) {
  const Icon = DOC_ICON[d.type] ?? FileText
  const left = d.expiry?.daysLeft
  const expiryTone = left === undefined ? '' : left < 0 ? 'bg-critical-50 text-critical-700' : left <= 30 ? 'bg-caution-50 text-caution-700' : 'bg-vital-50 text-vital-700'
  const expiryText = left === undefined ? null : left < 0 ? `Expired ${-left} day${left === -1 ? '' : 's'} ago` : left === 0 ? 'Expires today' : `${left} day${left === 1 ? '' : 's'} left`
  const decide = approve && d.current && d.status === 'pending'
  return (
    <li className={cn('flex flex-col overflow-hidden rounded-card bg-white shadow-tile ring-1 ring-ink-100 transition-shadow hover:shadow-card', !d.current && 'opacity-60')}>
      <div className="flex items-start gap-3.5 p-4 pb-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-tile bg-gradient-to-br from-brand-50 to-brand-100 text-brand-600 ring-1 ring-brand-100 ring-inset">
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-display text-title-sm font-bold text-ink-900">{d.label}</p>
            <DocumentChip doc={d} />
          </div>
          {d.pharmacy ? (
            <Link href={`/pharmacy/partners/${encodeURIComponent(d.pharmacy.code)}?tab=compliance`} className="mt-0.5 inline-flex items-center gap-1.5 text-body-sm font-medium text-brand-700 hover:underline">
              <Store className="size-3.5" aria-hidden />
              {d.pharmacy.name}
            </Link>
          ) : null}
          {d.staff ? <p className="text-caption text-ink-500">Pharmacist: {d.staff.name}{d.staff.pharmacistRegNo ? ` · Reg. ${d.staff.pharmacistRegNo}` : ''}</p> : null}
        </div>
      </div>

      <dl className="mx-4 grid grid-cols-3 gap-px overflow-hidden rounded-tile bg-ink-100 ring-1 ring-ink-100">
        {[
          ['Document no.', d.number ?? '—'],
          ['Valid from', d.validFrom ? date(d.validFrom) : '—'],
          ['Valid until', d.validUntil ? date(d.validUntil) : '—'],
        ].map(([k, v]) => (
          <div key={k} className="bg-ink-50/70 px-3 py-2.5">
            <dt className="text-[11px] font-semibold uppercase tracking-[.06em] text-ink-400">{k}</dt>
            <dd className="tnum mt-0.5 truncate text-body-sm font-semibold text-ink-900">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap items-center gap-2 px-4 pt-3 text-caption text-ink-500">
        {expiryText ? <span className={cn('rounded-chip px-2 py-0.5 font-semibold', expiryTone)}>{expiryText}</span> : null}
        <span>
          Uploaded {dateTime(d.uploadedAt)}
          {d.uploadedBy?.name ? ` by ${d.uploadedBy.name}` : ''}
        </span>
      </div>
      {d.review?.note ? <p className={cn('px-4 pt-1.5 text-caption', d.status === 'rejected' ? 'text-critical-700' : 'text-ink-500')}>“{d.review.note}”</p> : null}
      <div className="h-4" />

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-ink-100 bg-ink-50/40 px-4 py-3">
        {d.file ? (
          <button
            type="button"
            onClick={() => void openFile(() => documentFile(d.id))}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-chip bg-white px-2.5 py-1.5 text-left ring-1 ring-ink-100 hover:ring-brand-300"
            title={`Open ${d.file.name}`}
          >
            <FileCheck2 className="size-4 shrink-0 text-ink-400" aria-hidden />
            <span className="min-w-0 truncate text-caption font-medium text-ink-700">{d.file.name}</span>
            <span className="tnum shrink-0 text-caption text-ink-400">{kb(d.file.sizeBytes)}</span>
            <Eye className="ml-auto size-4 shrink-0 text-brand-600" aria-hidden />
          </button>
        ) : (
          <span className="flex-1 text-caption text-ink-400">No file attached</span>
        )}
        {decide ? (
          <span className="flex shrink-0 items-center gap-1.5">
            <Button size="sm" variant="destructive-soft" onClick={() => rejectDocumentAction(d, done)}>
              <XCircle />
              Reject
            </Button>
            <Button size="sm" variant="success" onClick={() => verifyDocumentAction(d, done)}>
              <BadgeCheck />
              Verify
            </Button>
          </span>
        ) : null}
      </div>
    </li>
  )
}

export const QUEUE_ICONS = { changes: FilePen, documents: FileText, expiring: CalendarClock } as const
