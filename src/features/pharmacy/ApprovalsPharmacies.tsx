'use client'
import { useCallback, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, ChevronRight, Clock4, ExternalLink, FileText, MapPin, Store } from 'lucide-react'
import { ErrorState, KV, SectionTitle } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { date, dateTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { getPharmacy, type PartnerPharmacy } from '@/services/pharmacy.service'
import { listChangeRequests, listDocuments, type DocType, type PharmacyDocument } from '@/services/pharmacy-partner.service'
import { DocumentReviewCard } from './ApprovalsReview'
import { partnerHref } from './PartnerSheet'
import { PartnerStatusBadge } from './partner/OnboardingReview'
import { ChangeItem } from './partner/ComplianceTab'

export interface PharmacyGroup {
  code: string
  name: string
  docs: PharmacyDocument[]
  /** The longest-waiting upload (pending) or the soonest expiry (expiring). */
  oldest: string
  soonestDays: number | null
}

/** Documents grouped by pharmacy, the longest-waiting pharmacy first (expiring: the soonest expiry first). */
export function groupByPharmacy(rows: PharmacyDocument[], expiring: boolean): PharmacyGroup[] {
  const map = new Map<string, PharmacyGroup>()
  for (const d of rows) {
    const code = d.pharmacy?.code ?? '—'
    const g = map.get(code) ?? { code, name: d.pharmacy?.name ?? 'Unknown pharmacy', docs: [], oldest: d.uploadedAt, soonestDays: null }
    g.docs.push(d)
    if (d.uploadedAt < g.oldest) g.oldest = d.uploadedAt
    const left = d.expiry?.daysLeft
    if (left !== undefined && (g.soonestDays === null || left < g.soonestDays)) g.soonestDays = left
    map.set(code, g)
  }
  const list = [...map.values()]
  return expiring ? list.sort((a, b) => (a.soonestDays ?? 1e9) - (b.soonestDays ?? 1e9)) : list.sort((a, b) => a.oldest.localeCompare(b.oldest))
}

/** A pharmacy that submitted its onboarding: who, where, its licence and GSTIN, since when. Opens its page to review. */
export function NewPharmacyCard({ partner: p }: { partner: PartnerPharmacy }) {
  const place = [p.locality, p.city, p.state].filter(Boolean).join(', ')
  return (
    <li>
      <Link
        href={partnerHref(p.id)}
        className="group flex h-full flex-col rounded-card bg-white shadow-tile ring-1 ring-ink-100 transition-all hover:-translate-y-0.5 hover:shadow-card hover:ring-vital-300"
      >
        <span className="flex items-start gap-3.5 p-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-tile bg-gradient-to-br from-vital-600 to-brand-600 font-display text-body-sm font-extrabold text-white shadow-sm">
            {p.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-display text-title-sm font-bold text-ink-900">{p.name}</span>
              <PartnerStatusBadge status={p.status} />
            </span>
            <span className="tnum block text-caption text-ink-400">{p.id}{p.legalName ? ` · ${p.legalName}` : ''}</span>
            {place ? <span className="mt-1 flex items-center gap-1.5 text-caption text-ink-500"><MapPin className="size-3.5" aria-hidden />{place}</span> : null}
          </span>
        </span>
        <span className="mx-4 grid grid-cols-2 gap-px overflow-hidden rounded-tile bg-ink-100 ring-1 ring-ink-100">
          {[['Drug licence', p.licence || '—'], ['GSTIN', p.gstin || '—']].map(([k, v]) => (
            <span key={k} className="bg-ink-50/70 px-3 py-2">
              <span className="block text-[11px] font-semibold uppercase tracking-[.06em] text-ink-400">{k}</span>
              <span className="tnum block truncate text-body-sm font-semibold text-ink-900">{v}</span>
            </span>
          ))}
        </span>
        <span className="mt-auto flex items-center justify-between gap-2 px-4 pt-3 pb-4 text-caption">
          <span className="flex items-center gap-1.5 text-ink-500"><Clock4 className="size-3.5" aria-hidden />{p.onboardingSubmittedAt ? `Submitted ${dateTime(p.onboardingSubmittedAt)}` : 'Submitted'}</span>
          <span className="inline-flex items-center gap-1 font-semibold text-vital-700">Review<ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden /></span>
        </span>
      </Link>
    </li>
  )
}

/** One pharmacy in the queue: how many documents wait, which ones, since when. Opens the review sheet. */
export function PharmacyQueueCard({ group: g, expiring, onOpen }: { group: PharmacyGroup; expiring: boolean; onOpen: () => void }) {
  const n = g.docs.length
  const labels = [...new Set(g.docs.map((d) => d.label))]
  const soon = g.soonestDays
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="group flex w-full items-center gap-3.5 rounded-card bg-white p-4 text-left shadow-tile ring-1 ring-ink-100 transition-all hover:-translate-y-0.5 hover:shadow-card hover:ring-brand-300"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-tile bg-gradient-to-br from-brand-50 to-brand-100 text-brand-600 ring-1 ring-brand-100 ring-inset">
          <Store className="size-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-display text-title-sm font-bold text-ink-900">{g.name}</span>
            <span className="tnum text-caption text-ink-400">{g.code}</span>
          </span>
          <span className="mt-1 flex flex-wrap gap-1.5">
            {labels.slice(0, 4).map((l) => (
              <span key={l} className="inline-flex items-center gap-1 rounded-chip bg-ink-50 px-2 py-0.5 text-caption text-ink-600">
                <FileText className="size-3" aria-hidden />
                {l}
              </span>
            ))}
            {labels.length > 4 ? <span className="rounded-chip bg-ink-50 px-2 py-0.5 text-caption text-ink-500">+{labels.length - 4} more</span> : null}
          </span>
          <span className="mt-1 block text-caption text-ink-500">
            {expiring
              ? soon === null
                ? null
                : soon < 0
                  ? <span className="font-semibold text-critical-700">Expired {-soon} day{soon === -1 ? '' : 's'} ago</span>
                  : <span className="font-semibold text-caution-700">Soonest expiry in {soon} day{soon === 1 ? '' : 's'}</span>
              : `Waiting since ${dateTime(g.oldest)}`}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <span className={cn('tnum font-display text-[24px] font-extrabold leading-none', expiring ? 'text-caution-700' : 'text-brand-700')}>{n}</span>
          <span className="text-caption text-ink-400">document{n === 1 ? '' : 's'}</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-ink-300 transition-colors group-hover:text-brand-600" aria-hidden />
      </button>
    </li>
  )
}

/**
 * The pharmacy under review: its registered details next to the documents waiting (or expiring) and
 * any pending legal detail change requests, so a reviewer checks the documents against the details.
 */
export function PharmacyReviewSheet({ code, name, expiring, type, approve, onClose, done }: { code: string; name: string; expiring: boolean; type: DocType | ''; approve: boolean; onClose: () => void; done: () => void }) {
  const [tick, setTick] = useState(0)
  const pharmacyFetch = useCallback(() => getPharmacy(code), [code])
  const docsFetch = useCallback(() => listDocuments(expiring ? { status: 'verified', expiringWithin: 30, type, pharmacy: code, limit: 100 } : { status: 'pending', type, pharmacy: code, limit: 100 }), [code, expiring, type])
  const changesFetch = useCallback(() => listChangeRequests({ status: 'pending', pharmacy: code, limit: 50 }), [code])
  const p = useResource(pharmacyFetch, `${code}:${tick}`, { keepOnError: true })
  const docs = useResource(docsFetch, `${code}:${expiring}:${type}:${tick}`, { keepOnError: true })
  const changes = useResource(changesFetch, `${code}:${tick}`, { keepOnError: true })
  const after = () => {
    setTick((n) => n + 1)
    done()
  }
  const ph = p.data
  const docRows = useMemo(() => docs.data?.rows ?? [], [docs.data])
  const changeRows = changes.data?.rows ?? []
  const address = ph ? [ph.addressLine, ph.locality, ph.city, ph.state, ph.pincode].filter(Boolean).join(', ') : ''
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        className="sm:max-w-[760px]"
        title={ph?.name ?? name}
        description={code}
        badge={ph ? <PartnerStatusBadge status={ph.status} /> : null}
        footer={
          <Button variant="secondary" asChild>
            <Link href={`${partnerHref(code)}?tab=compliance`}>
              <ExternalLink />
              Open full profile
            </Link>
          </Button>
        }
      >
        <SectionTitle>Pharmacy details</SectionTitle>
        {p.error && !ph ? (
          <ErrorState message={p.error} onRetry={p.reload} />
        ) : !ph ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <div className="rounded-card bg-ink-50/60 p-4 ring-1 ring-ink-100">
            <KV
              items={[
                ['Legal name', ph.legalName || '—'],
                ['Drug licence no.', ph.licence || '—'],
                ['Licence valid until', ph.dlValidUntil ? date(ph.dlValidUntil) : '—'],
                ['GSTIN', ph.gstin || '—'],
                ['Pharmacist', ph.pharmacistName ? `${ph.pharmacistName}${ph.pharmacistRegNo ? ` · Reg. ${ph.pharmacistRegNo}` : ''}` : '—'],
                ['Phone', ph.phone || '—'],
                ['Address', address || '—'],
                ['Submitted for review', ph.onboardingSubmittedAt ? dateTime(ph.onboardingSubmittedAt) : '—'],
              ]}
            />
          </div>
        )}

        <SectionTitle className="mt-6">
          {expiring ? 'Expiring documents' : 'Documents to verify'}
          {docs.data ? ` (${docs.data.total})` : ''}
        </SectionTitle>
        {docs.error && !docs.data ? (
          <ErrorState message={docs.error} onRetry={docs.reload} />
        ) : !docs.data ? (
          <Skeleton className="h-56 w-full rounded-card" />
        ) : !docRows.length ? (
          <p className="rounded-card bg-vital-50 px-4 py-3 text-body-sm text-vital-700">{expiring ? 'Nothing expiring for this pharmacy.' : 'All documents for this pharmacy are reviewed.'}</p>
        ) : (
          <ul className="grid grid-cols-1 gap-3">
            {docRows.map((d) => <DocumentReviewCard key={d.id} doc={d} approve={approve && !expiring} done={after} />)}
          </ul>
        )}

        {changeRows.length ? (
          <>
            <SectionTitle className="mt-6">Pending detail changes ({changeRows.length})</SectionTitle>
            <ul className="space-y-3">
              {changeRows.map((x) => <ChangeItem key={x.id} change={x} approve={approve} done={after} />)}
            </ul>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
