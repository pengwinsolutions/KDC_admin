'use client'
/** A doctor's profile (GET /public/doctors/:code): fees, next availability, about, credentials, reviews. */
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Award, BadgeCheck, Building2, Heart, Languages, ThumbsUp, Users } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/data/primitives'
import { errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { Avatar, Badge, CardSkeleton, PageHeader, Section, rupees } from '../ui/premium'
import { getAvailability, getDoctor, getReviews, listSavedDoctors, photoSrc, setSavedDoctor, type ConsultMode } from '@/services/portal/patient-consult'
import { DateSkeleton, DateStrip, MODE, NextSlotChip, Stars, consultMinutes, doctorSpecialty, lowestFee, memberPrice, plural, todayIst, useCareRules, useLoad, usePlus } from './shared'
import { NotFound } from './appointment-ui'

function ago(at: string): string {
  const days = Math.floor((Date.now() - new Date(at).getTime()) / 86_400_000)
  if (days < 1) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 30) return `${days} days ago`
  const months = Math.floor(days / 30)
  return months < 12 ? `${months} month${months > 1 ? 's' : ''} ago` : `${Math.floor(months / 12)} year${months >= 24 ? 's' : ''} ago`
}

function Stat({ value, label, Icon }: { value: string; label: string; Icon: typeof Award }) {
  return (
    <div className="flex min-w-0 flex-col items-center px-1 py-1 text-center">
      <Icon className="size-4 text-brand-600" aria-hidden />
      <span className="tnum mt-1.5 font-display text-title-sm font-extrabold text-ink-900">{value}</span>
      <span className="max-w-full truncate text-caption text-ink-400">{label}</span>
    </div>
  )
}

export function DoctorProfileScreen({ code }: { code: string }) {
  const router = useRouter()
  const doc = useLoad(() => getDoctor(code), code)
  const reviews = useLoad(() => getReviews(code), `r${code}`)
  const saved = useLoad(() => listSavedDoctors().then((r) => r.map((d) => d.code)).catch(() => [] as string[]), 'saved')
  const [savedOverride, setSavedOverride] = useState<boolean | null>(null)
  const [saving, setSaving] = useState(false)
  const plus = usePlus()
  const rules = useCareRules()
  const d = doc.data
  const [pickMode, setPickMode] = useState<ConsultMode | null>(null)
  const mode: ConsultMode | null = d ? (pickMode && d.modes.includes(pickMode) ? pickMode : (d.modes[0] ?? null)) : null
  const today = todayIst()
  const week = useLoad(() => (mode ? getAvailability(code, mode, today, 7) : Promise.resolve(null)), `${code}-${mode}`)

  if (doc.status === 404) return <NotFound what="Doctor" back={{ href: '/my/doctors', label: 'All doctors' }} />
  if (doc.error) return <div className="rounded-card bg-white shadow-tile"><ErrorState message={doc.error} onRetry={doc.reload} /></div>
  if (!d) {
    return (
      <div className="space-y-5">
        <div className="h-48 animate-pulse rounded-card bg-white shadow-card" />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <CardSkeleton rows={5} />
          <CardSkeleton rows={4} />
        </div>
      </div>
    )
  }

  const rate = plus?.rate ?? 0
  const isSaved = savedOverride ?? saved.data?.includes(d.code) ?? false
  const toggleSave = async () => {
    setSaving(true)
    try {
      await setSavedDoctor(d.code, !isSaved)
      setSavedOverride(!isSaved)
      toast.success(isSaved ? 'Removed from saved doctors' : 'Saved to your doctors')
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setSaving(false)
    }
  }
  const rows = reviews.data?.rows ?? []
  const dist = [5, 4, 3, 2, 1].map((n) => ({ n, pct: rows.length ? Math.round((rows.filter((r) => r.rating === n).length / rows.length) * 100) : 0 }))
  // Only reviews that use the tag say anything about recommending: with none, the figure is hidden rather than a misleading 0%.
  const recommended = rows.filter((r) => r.tags.includes('Would recommend')).length
  const recommend = recommended ? `${Math.round((recommended / rows.length) * 100)}%` : null
  const from = lowestFee(d)
  const bookHref = (extra?: Record<string, string>) => `/my/doctors/${encodeURIComponent(d.code)}/book?${new URLSearchParams({ ...(mode && extra ? { mode } : {}), ...extra }).toString()}`

  return (
    <div className="space-y-5">
      <PageHeader back={{ href: '/my/doctors', label: 'All doctors' }} title="Doctor profile" />

      <section className="relative overflow-hidden rounded-card bg-gradient-to-br from-brand-900 via-brand-700 to-brand-500 p-6 text-white shadow-lift sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <Avatar name={d.name} src={photoSrc(d.photoUrl)} size={96} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-[26px] leading-tight font-extrabold tracking-tight sm:text-[30px]">{d.name}</h1>
              <BadgeCheck className="size-6 text-white/90" aria-label="Verified" />
            </div>
            <p className="mt-1 text-body-lg font-medium text-white/85">{doctorSpecialty(d)}{d.subSpecialty ? ` · ${d.subSpecialty}` : ''}</p>
            <p className="mt-0.5 text-body-sm text-white/65">{d.qualification}</p>
            <p className="mt-2 flex items-center gap-2 text-body-sm text-white/80">
              <Building2 className="size-4" aria-hidden />
              {[d.hospital, d.locality].filter(Boolean).join(' · ')}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button variant="secondary" onClick={toggleSave} disabled={saving} aria-pressed={isSaved} className="bg-white/12 text-white ring-white/30 hover:bg-white/20">
              <Heart className={cn(isSaved && 'fill-white')} />
              {isSaved ? 'Saved' : 'Save'}
            </Button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="min-w-0 space-y-5">
          <div className={cn('grid divide-x divide-ink-50 rounded-card bg-white py-4 shadow-card', recommend ? 'grid-cols-4' : 'grid-cols-3')}>
            <Stat value={`${d.experienceYears ?? 0}+`} label="Years" Icon={Award} />
            <Stat value={d.consults < 1000 ? String(d.consults) : `${(d.consults / 1000).toFixed(1)}k`} label="Consults" Icon={Users} />
            <Stat value={d.reviews ? Number(d.rating).toFixed(1) : '—'} label="Rating" Icon={Heart} />
            {recommend ? <Stat value={recommend} label="Recommend" Icon={ThumbsUp} /> : null}
          </div>

          <Section title="Consultation fees">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {d.modes.map((m) => {
                const fee = d.fees[m] ?? 0
                const I = MODE[m].Icon
                return (
                  <div key={m} className="rounded-tile bg-white p-4 shadow-tile ring-1 ring-ink-50">
                    <span className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-600"><I className="size-4" aria-hidden /></span>
                    <p className="mt-2 text-caption font-semibold text-ink-500">{MODE[m].label}</p>
                    <p className="flex items-baseline gap-1.5">
                      <span className="tnum font-display text-title-sm font-extrabold text-ink-900">{rupees(memberPrice(fee, rate))}</span>
                      {rate ? <span className="tnum text-caption text-ink-300 line-through">{rupees(fee)}</span> : null}
                    </p>
                    <p className="text-caption text-ink-400">{consultMinutes(m)} min</p>
                  </div>
                )
              })}
            </div>
          </Section>

          <Section
            title="Next availability"
            description="Pick a day to see open times."
            action={<Link href={bookHref()} className="text-body-sm font-semibold text-brand-700 hover:underline">Full calendar</Link>}
          >
            {d.modes.length > 1 ? (
              <div className="mb-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Consultation type">
                {d.modes.map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setPickMode(m)} className={cn('h-8 rounded-full px-3 text-body-sm font-medium', mode === m ? 'bg-brand-600 text-white' : 'bg-white text-ink-600 ring-1 ring-inset ring-ink-100 hover:bg-brand-50/60')}>
                    {MODE[m].short}
                  </button>
                ))}
              </div>
            ) : null}
            {d.onLeave || week.data?.onLeave ? (
              <p className="rounded-tile bg-caution-50 px-4 py-3 text-body-sm text-caution-700">{d.name} is on leave and isn’t taking bookings right now.</p>
            ) : week.error ? (
              <p className="text-body-sm text-critical-700">{week.error}</p>
            ) : !week.data ? (
              <DateSkeleton />
            ) : (
              <DateStrip days={week.data.days} value={null} onChange={(date) => router.push(bookHref({ date }))} />
            )}
          </Section>

          <Section title="About">
            <p className="text-body leading-relaxed text-ink-600">{d.about || 'The doctor hasn’t added an introduction yet.'}</p>
          </Section>

          <Section title="Qualifications & experience">
            <ul className="space-y-4">
              {d.qualifications.map((q) => (
                <li key={`${q.degree}-${q.institution}`} className="flex gap-3">
                  <span className="mt-2 size-2 shrink-0 rounded-full bg-brand-600" aria-hidden />
                  <div>
                    <p className="font-semibold text-ink-900">{q.degree}</p>
                    <p className="text-body-sm text-ink-500">{q.institution}</p>
                    {q.yearFrom ? <p className="text-caption text-ink-400">{q.yearFrom} – {q.yearTo ?? 'present'}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
            {d.regNo ? (
              <p className="mt-4 flex items-center gap-2 border-t border-ink-50 pt-4 text-caption text-ink-400">
                <Award className="size-3.5" aria-hidden />
                Reg. No. {d.regNo}{d.council ? ` · ${d.council}` : ''}
              </p>
            ) : null}
          </Section>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {d.subSpecialty ? (
              <Section title="Areas of specialisation">
                <Badge tone="brand">{d.subSpecialty}</Badge>
              </Section>
            ) : null}
            <Section>
              <div className="flex items-center gap-3">
                <Languages className="size-5 shrink-0 text-brand-600" aria-hidden />
                <div>
                  <p className="font-semibold text-ink-900">Speaks {d.languages.join(', ')}</p>
                  <p className="text-caption text-ink-400">Consultations available in all listed languages</p>
                </div>
              </div>
            </Section>
          </div>

          <Section title={`Reviews (${d.reviews.toLocaleString('en-IN')})`} description="Reviews are anonymous: from verified patients only.">
            <div className="flex min-w-0 flex-col gap-6 sm:flex-row sm:items-center">
              <div className="text-center">
                <p className="tnum font-display text-[40px] leading-none font-extrabold text-ink-900">{d.reviews ? Number(d.rating).toFixed(1) : '—'}</p>
                <div className="mt-2"><Stars value={Number(d.rating) || 0} /></div>
                <p className="mt-1 text-caption text-ink-400">{d.reviews.toLocaleString('en-IN')} ratings</p>
              </div>
              <div className="flex-1 space-y-1.5">
                {dist.map((r) => (
                  <div key={r.n} className="flex items-center gap-2">
                    <span className="tnum w-3 text-caption text-ink-400">{r.n}</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-50"><span className="block h-full rounded-full bg-caution-500" style={{ width: `${r.pct}%` }} /></span>
                    <span className="tnum w-9 text-right text-caption text-ink-400">{r.pct}%</span>
                  </div>
                ))}
              </div>
            </div>
            {reviews.loading ? (
              <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">{[0, 1].map((i) => <div key={i} className="h-24 animate-pulse rounded-tile bg-ink-50" />)}</div>
            ) : rows.length ? (
              <ul className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
                {rows.slice(0, 6).map((r, i) => (
                  <li key={i} className="min-w-0 rounded-tile bg-white p-4 shadow-tile ring-1 ring-ink-50">
                    <div className="flex items-center gap-2.5">
                      <Avatar name="Verified patient" size={32} />
                      <div className="min-w-0 flex-1">
                        <p className="text-body-sm font-bold text-ink-900">Verified patient</p>
                        <p className="truncate text-caption text-ink-400">{[r.tags.slice(0, 2).join(' · '), ago(r.createdAt)].filter(Boolean).join(' · ')}</p>
                      </div>
                      <Stars value={r.rating} size={12} />
                    </div>
                    <p className="mt-3 text-body-sm break-words text-ink-600 [overflow-wrap:anywhere]">{r.note ?? r.tags.join(', ')}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-5 text-body-sm text-ink-400">No reviews yet.</p>
            )}
          </Section>
        </div>

        <aside className="lg:sticky lg:top-20">
          <div className="rounded-card bg-white p-5 shadow-card">
            <p className="text-caption text-ink-400">Starts from</p>
            <p className="mt-0.5 flex items-baseline gap-2">
              <span className="tnum font-display text-title-lg font-extrabold text-ink-900">{rupees(memberPrice(from, rate))}</span>
              {rate ? <span className="tnum text-body-sm text-ink-300 line-through">{rupees(from)}</span> : null}
              {rate ? <Badge tone="caution">KDC+ Plus</Badge> : null}
            </p>
            <div className="mt-3"><NextSlotChip d={d} /></div>
            <Button asChild={!d.onLeave} size="lg" disabled={d.onLeave} className="mt-5 w-full shadow-cta">
              {d.onLeave ? <span>Book Consultation</span> : <Link href={bookHref()}>Book Consultation</Link>}
            </Button>
            <ul className="mt-4 space-y-1.5 text-caption text-ink-500">
              <li>· {d.modes.map((m) => MODE[m].short).join(', ')} consultations</li>
              <li>· Prescription saved to your KDC+ records</li>
              {d.freeFollowUp && rules.freeFollowUpDays > 0 ? <li>· Free follow-up within {plural(rules.freeFollowUpDays, 'day')}</li> : null}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  )
}
