'use client'
import { date, rupee } from '@/lib/format'
import type { OrderLine } from '@/types'

/** An order's items with their tax snapshot (HSN, GST) and the stock batches reserved for them. */
export function OrderLines({ lines, loadingDetail }: { lines: OrderLine[]; loadingDetail?: boolean }) {
  return (
    <ul className="divide-y divide-ink-50">
      {lines.map((l, i) => {
        const tax = [l.hsnCode ? `HSN ${l.hsnCode}` : null, l.gstRate !== null && l.gstRate !== undefined ? `GST ${l.gstRate}%` : null].filter(Boolean).join(' · ')
        const allocated = (l.batches ?? []).reduce((t, b) => t + b.qty, 0)
        return (
          <li key={(l.itemId ?? l.medicineId) + i} className="py-2 text-body-sm">
            <div className="tnum flex items-start justify-between gap-3">
              <span className="min-w-0 text-ink-800">
                {l.name} <span className="text-ink-400">× {l.qty}</span>
              </span>
              <span>{rupee(l.price * l.qty)}</span>
            </div>
            {tax ? <div className="tnum mt-0.5 text-caption text-ink-400">{tax}</div> : null}
            {l.batches?.length ? (
              <ul className="mt-1 flex flex-wrap gap-1.5" aria-label={`Batches for ${l.name}`}>
                {l.batches.map((b, k) => (
                  <li key={(b.batchId ?? b.batchNo) + k} className="tnum rounded-chip bg-ink-50 px-2 py-0.5 text-caption text-ink-600">
                    Batch {b.batchNo} · exp {date(b.expiryDate)} · {b.qty}
                  </li>
                ))}
                {allocated !== l.qty ? <li className="rounded-chip bg-caution-50 px-2 py-0.5 text-caption text-caution-700">{allocated} of {l.qty} allocated</li> : null}
              </ul>
            ) : l.batches && !loadingDetail ? (
              <div className="mt-0.5 text-caption text-ink-400">No batches allocated yet</div>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
