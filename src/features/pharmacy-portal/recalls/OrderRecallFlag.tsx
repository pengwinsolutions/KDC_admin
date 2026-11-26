'use client'
import Link from 'next/link'
import { useCallback } from 'react'
import { ShieldAlert } from 'lucide-react'
import { useResource } from '@/hooks/useResource'
import { count } from '@/lib/format'
import type { Recall, RecallOrder, StockControlApi } from '@/services/portal/stock-control'
import { useStoreCaps, useStoreScope } from '../store-scope'

/**
 * Whether an order is flagged by an active recall at this store. The order itself
 * doesn't say, so this reads the recall inbox (active recalls, a short session cache)
 * and their order lists.
 */
const TTL_MS = 30_000
let cache: { api: StockControlApi; at: number; recalls: Promise<Recall[]> } | null = null

function activeRecalls(api: StockControlApi): Promise<Recall[]> {
  if (cache && cache.api === api && Date.now() - cache.at < TTL_MS) return cache.recalls
  const recalls = api
    .listRecalls({ page: 1, pageSize: 50, filters: { status: 'active' } })
    .then((p) => Promise.all(p.rows.filter((r) => r.progress.ordersFlagged > 0).map((r) => api.getRecall(r.code))))
  recalls.catch(() => (cache = null))
  cache = { api, at: Date.now(), recalls }
  return recalls
}

export function useOrderRecall(orderCode: string) {
  const { stock, kind } = useStoreScope()
  const { viewStock } = useStoreCaps()
  const on = kind === 'portal' && viewStock
  const fetch = useCallback(async () => {
    if (!on) return []
    const recalls = await activeRecalls(stock)
    return recalls.flatMap((r) => r.orders.filter((o) => o.code === orderCode).map((o) => ({ recall: r, order: o })))
  }, [on, stock, orderCode])
  return useResource(fetch, `${orderCode}:${on}`)
}

/** The recall flag on the order screen, with the re-pick prompt while stock is still on a recalled batch. */
export function OrderRecallFlag({ orderCode, status }: { orderCode: string; status: string }) {
  const { href } = useStoreScope()
  const res = useOrderRecall(orderCode)
  const hits = (res.data ?? []) as { recall: Recall; order: RecallOrder }[]
  const open = hits.filter((h) => h.order.needsRepick)
  if (!hits.length) return null
  const packing = ['confirmed', 'accepted', 'assigned', 'packing'].includes(status)
  return (
    <div className={open.length ? 'mb-4 rounded-tile bg-critical-50 px-4 py-3 ring-1 ring-critical-100' : 'mb-4 rounded-tile bg-ink-50 px-4 py-3'} role={open.length ? 'alert' : 'status'}>
      <p className={open.length ? 'flex items-start gap-2 text-body-sm font-medium text-critical-800' : 'flex items-start gap-2 text-body-sm font-medium text-ink-700'}>
        <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          Recall{' '}
          {hits.map((h, i) => (
            <span key={h.recall.code}>
              {i ? ', ' : ''}
              <Link href={href(`/recalls/${encodeURIComponent(h.recall.code)}`)} className="tnum underline">{h.recall.code}</Link> ({h.recall.medicine.name}, batch{h.recall.batchNumbers.length === 1 ? '' : 'es'} {h.recall.batchNumbers.join(', ')})
            </span>
          ))}
        </span>
      </p>
      <ul className="mt-1 space-y-0.5 pl-6 text-caption text-ink-700">
        {hits.map(({ recall, order }) => (
          <li key={recall.code}>
            {order.outcome === 'short'
              ? `${count(order.stillOnRecalledBatch || order.qty - order.movedQty)} pack${(order.stillOnRecalledBatch || order.qty - order.movedQty) === 1 ? '' : 's'} are still on the recalled batch: the order can’t be packed until you re-pick them from other batches${packing ? ' in the Pack step below' : ''}, or cancel it.`
              : order.outcome === 'in_transit'
                ? 'It was already out for delivery when the recall came. Contact the patient and arrange a return if the recalled batch was sent.'
                : order.needsRepick
                  ? `The reservation moved to other stock (${count(order.movedQty)} pack${order.movedQty === 1 ? '' : 's'}). Check the pick when packing.`
                  : 'Re-picked; nothing left on the recalled batch.'}
          </li>
        ))}
      </ul>
    </div>
  )
}
