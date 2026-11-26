'use client'
import Link from 'next/link'
import { useCallback } from 'react'
import { ClipboardList } from 'lucide-react'
import { Panel, StatusBadge } from '@/components/data/primitives'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { count, date } from '@/lib/format'
import type { ReceiptLine } from '@/services/portal/inventory'
import { PO_STATUS_LABEL, PO_TONE, type PurchaseOrder } from '@/services/portal/store'
import { useStoreScope } from '../pharmacy-portal/store-scope'
import { Progress } from './progress'

export type LinkedPo = PurchaseOrder & { outstanding: Map<string, number> }

const none = () => Promise.resolve(null)

/** The purchase order a receipt was made from (KDC+ Store, and partners since Wave 4). */
export function useLinkedPo(code: string | null) {
  const { purchasing } = useStoreScope()
  const fetchPo = useCallback(async (): Promise<LinkedPo | null> => {
    if (!code) return null
    const po = await purchasing.getPurchaseOrder(code)
    return { ...po, outstanding: new Map(po.lines.map((l) => [l.id, l.outstanding])) }
  }, [code, purchasing])
  return useResource(code ? fetchPo : none, code ?? '')
}

/**
 * The linked PO on a receipt: per PO line, ordered / received so far / outstanding, and
 * (on a posted or viewed receipt) what this receipt brings in.
 */
export function LinkedPoPanel({ code, po, lines, editing, className }: { code: string; po: ReturnType<typeof useLinkedPo>; lines?: ReceiptLine[]; editing?: boolean; className?: string }) {
  const { href } = useStoreScope()
  const p = po.data
  const here = new Map<string, number>()
  for (const l of lines ?? []) if (l.poLineId) here.set(l.poLineId, (here.get(l.poLineId) ?? 0) + l.qty)
  return (
    <Panel
      className={className}
      title={
        <span className="inline-flex flex-wrap items-center gap-2">
          <ClipboardList className="size-4 text-ink-400" aria-hidden />
          Purchase order{' '}
          <Link href={href(`/purchase-orders/${encodeURIComponent(code)}`)} className="tnum text-brand-700 hover:underline">{code}</Link>
          {p ? <StatusBadge label={PO_STATUS_LABEL[p.status] ?? p.status} tone={PO_TONE[p.status] ?? 'neutral'} /> : null}
        </span>
      }
      description={editing ? 'Received quantities can’t exceed what is outstanding on each PO line (free packs don’t count, and can’t exceed the free packs expected). Posting updates the PO.' : p ? [p.supplier?.name, p.orderDate ? `ordered ${date(p.orderDate)}` : null].filter(Boolean).join(' · ') : undefined}
    >
      {po.error ? (
        <p className="text-body-sm text-ink-500" role="alert">Couldn’t load {code}: {po.error} <button type="button" className="font-medium text-brand-700 underline" onClick={po.reload}>Try again</button></p>
      ) : !p ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <ul className="divide-y divide-ink-50" aria-label={`Lines of ${code}`}>
          {p.lines.map((l) => (
            <li key={l.id} className="grid gap-1 py-2 text-body-sm sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] sm:items-center sm:gap-4">
              <div className="min-w-0">
                <div className="truncate font-medium text-ink-800">{l.name || l.medicineCode}</div>
                <div className="tnum text-caption text-ink-400">
                  Ordered {count(l.qtyOrdered)} · received {count(l.qtyReceived)} · <span className={l.outstanding ? 'font-medium text-caution-700' : 'text-vital-700'}>{count(l.outstanding)} outstanding</span>
                  {here.get(l.id) ? <> · this receipt {count(here.get(l.id)!)}</> : null}
                  {l.freeQtyExpected ? <> · free {count(l.freeQtyReceived)} / {count(l.freeQtyExpected)}</> : null}
                </div>
              </div>
              <Progress value={l.qtyReceived} max={l.qtyOrdered} label={`${l.name || l.medicineCode}: ${l.qtyReceived} of ${l.qtyOrdered} received`} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
