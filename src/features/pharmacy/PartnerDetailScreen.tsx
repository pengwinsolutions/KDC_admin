'use client'
import { useCallback, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Pencil } from 'lucide-react'
import { ErrorState } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { getPharmacy, type PartnerPharmacy } from '@/services/pharmacy.service'
import { can } from '@/store/session.store'
import { PartnerHero } from './partner/PartnerHero'
import { PartnerStatus, PartnerTabs, partnerHref, type PartnerTab } from './PartnerSheet'

/** Admin → Pharmacy → a partner on a page of its own (the sheet's tabs, wider): `/pharmacy/partners/:code?tab=`. */
export function PartnerDetailScreen({ code, initialTab }: { code: string; initialTab: PartnerTab }) {
  const fetcher = useCallback(() => getPharmacy(code), [code])
  const res = useResource(fetcher, code)
  const [tab, setTabState] = useState<PartnerTab>(initialTab)
  const [tick, setTick] = useState(0)
  // The latest copy after an action in the tabs (an approval changes the status shown here).
  const [latest, setLatest] = useState<PartnerPharmacy | null>(null)
  // The tab is kept in the address (shareable, survives a reload) without a navigation.
  const setTab = (t: PartnerTab) => {
    setTabState(t)
    window.history.replaceState(null, '', t === 'details' ? partnerHref(code) : `${partnerHref(code)}?tab=${t}`)
  }
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!res.data)
    return (
      <div className="space-y-4" aria-busy>
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  const p = latest?.id === res.data.id ? latest : res.data
  return (
    <>
      <Link href="/pharmacy?tab=partners" className="mb-2 inline-flex items-center gap-1 text-body-sm text-ink-500 hover:text-ink-800">
        <ArrowLeft className="size-4" />Partner pharmacies
      </Link>
      <PartnerHero
        partner={p}
        status={<PartnerStatus partner={p} tick={tick} />}
        actions={can('pharmacy.edit') ? <Button variant="secondary" asChild className="border-0 bg-white text-brand-700 shadow-sm hover:bg-white/90"><Link href={`${partnerHref(p.id)}/edit`}><Pencil />Edit partner</Link></Button> : null}
      />
      <div className="rounded-card bg-white px-5 pt-3 pb-5 shadow-tile">
        <PartnerTabs key={p.id} partner={res.data} tab={tab} onTab={setTab} onPartnerChange={(x) => { setLatest(x); setTick((n) => n + 1) }} onStatusChange={() => setTick((n) => n + 1)} />
      </div>
    </>
  )
}
