'use client'
import { useCallback, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Pencil } from 'lucide-react'
import { ErrorState, PageHeader } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { getPharmacy } from '@/services/pharmacy.service'
import { can } from '@/store/session.store'
import { PartnerStatus, PartnerTabs, partnerHref, type PartnerTab } from './PartnerSheet'

/** Admin → Pharmacy → a partner on a page of its own (the sheet's tabs, wider): `/pharmacy/partners/:code?tab=`. */
export function PartnerDetailScreen({ code, initialTab }: { code: string; initialTab: PartnerTab }) {
  const fetcher = useCallback(() => getPharmacy(code), [code])
  const res = useResource(fetcher, code)
  const [tab, setTabState] = useState<PartnerTab>(initialTab)
  const [tick, setTick] = useState(0)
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
  const p = res.data
  return (
    <>
      <Link href="/pharmacy?tab=partners" className="mb-2 inline-flex items-center gap-1 text-body-sm text-ink-500 hover:text-ink-800">
        <ArrowLeft className="size-4" />Partner pharmacies
      </Link>
      <PageHeader
        title={p.name}
        description={`${p.id} · ${[p.locality, p.city].filter(Boolean).join(', ')}`}
        actions={
          <>
            <PartnerStatus partner={p} tick={tick} />
            {can('pharmacy.edit') ? <Button variant="secondary" asChild><Link href={`${partnerHref(p.id)}/edit`}><Pencil />Edit partner</Link></Button> : null}
          </>
        }
      />
      <div className="rounded-card bg-white px-5 pt-3 pb-5 shadow-tile">
        <PartnerTabs key={p.id} partner={p} tab={tab} onTab={setTab} onPartnerChange={() => setTick((n) => n + 1)} onStatusChange={() => setTick((n) => n + 1)} />
      </div>
    </>
  )
}
