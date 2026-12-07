'use client'
import { useCallback } from 'react'
import { ScrollText } from 'lucide-react'
import { SectionTitle, StatusBadge } from '@/components/data/primitives'
import { useResource } from '@/hooks/useResource'
import { dateTime, humanize } from '@/lib/format'
import { listAdminOrderChanges, orderPrescriptionFile, opsOf, type AdminPharmacyOrder } from '@/services/pharmacy.service'
import { paise } from '@/services/portal/returns'
import type { PharmacyOrder } from '@/types'
import { ChangeLineRow } from '../pharmacy-portal/changes/OrderChangesPanel'
import { OrderDocuments } from '../pharmacy-portal/OrderDocuments'
import { UploadViewer } from '../pharmacy-portal/OrderDetailScreen'
import { StoreScopeProvider } from '../pharmacy-portal/store-scope'

const prescriptionsOf = (o: PharmacyOrder) => (o as Partial<AdminPharmacyOrder>).prescriptions ?? []

/** The prescriptions attached to the order: KDC+ prescriptions by code, uploads opened in place (what "Verify prescription" signs off). */
export function PrescriptionFiles({ order, loading }: { order: PharmacyOrder; loading: boolean }) {
  if (!order.rxRequired) return null
  const rx = prescriptionsOf(order)
  return (
    <>
      <SectionTitle>Prescriptions</SectionTitle>
      {rx.length ? (
        <div className="space-y-2">
          {rx.map((p, i) =>
            p.kind === 'kdc' ? (
              <div key={i} className="flex items-start gap-3 rounded-tile p-3 ring-1 ring-ink-100">
                <ScrollText className="mt-0.5 size-5 shrink-0 text-brand-600" aria-hidden />
                <div>
                  <p className="font-medium text-ink-800">KDC+ prescription {p.code ?? ''}</p>
                  <p className="text-caption text-ink-500">Issued by a KDC+ doctor; it covers the medicines it lists.</p>
                </div>
              </div>
            ) : (
              <UploadViewer key={i} code={order.id} fileId={p.fileId} name={p.name} load={orderPrescriptionFile} />
            ),
          )}
        </div>
      ) : (
        <p className="text-caption text-ink-400">{loading ? 'Loading the prescriptions…' : 'No prescription attached.'}</p>
      )}
    </>
  )
}

/** Packing slip, labels and the partner's tax invoice (admin documents routes), for orders with a pharmacy. */
export function AdminOrderDocuments({ order }: { order: PharmacyOrder }) {
  if (!order.pharmacyId) return null
  return (
    <div className="mt-4">
      <StoreScopeProvider kind="admin">
        <OrderDocuments order={order} />
      </StoreScopeProvider>
    </div>
  )
}

/** Substitutions and quantity changes the pharmacy proposed to the patient (read-only). */
export function AdminOrderChanges({ order }: { order: PharmacyOrder }) {
  const fetchChanges = useCallback(() => listAdminOrderChanges(order.id), [order.id])
  const res = useResource(fetchChanges, `${order.id}:${order.status}`)
  const changes = res.data ?? []
  if (!opsOf(order) || (!changes.length && !res.error)) return null
  return (
    <>
      <SectionTitle>Changes proposed by the pharmacy</SectionTitle>
      {res.error ? <p className="text-caption text-ink-400">Couldn’t load the proposed changes: {res.error}</p> : null}
      <ul className="space-y-3">
        {changes.map((c) => (
          <li key={c.code} className="rounded-tile p-3 ring-1 ring-ink-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-body-sm font-medium text-ink-800">{c.code}</span>
              <StatusBadge label={humanize(c.status)} tone={c.status === 'accepted' ? 'success' : c.status === 'proposed' ? 'pending' : c.status === 'rejected' ? 'danger' : 'neutral'} />
            </div>
            <ul className="divide-y divide-ink-50">
              {c.lines.map((l) => <ChangeLineRow key={l.orderItemId} l={l} />)}
            </ul>
            <p className="tnum text-caption text-ink-500">
              {paise(c.oldTotalPaise)} → {paise(c.newTotalPaise)}
              {c.refundPaise ? ` · refund ${paise(c.refundPaise)}` : ''} · proposed {dateTime(c.createdAt)}
              {c.decidedAt ? ` · decided ${dateTime(c.decidedAt)}` : ''}
            </p>
            {c.note ? <p className="text-caption text-ink-500">Pharmacy’s note: “{c.note}”</p> : null}
            {c.decisionNote ? <p className="text-caption text-ink-500">Patient’s note: “{c.decisionNote}”</p> : null}
          </li>
        ))}
      </ul>
    </>
  )
}
