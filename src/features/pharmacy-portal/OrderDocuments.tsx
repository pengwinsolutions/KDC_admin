'use client'
import { useState } from 'react'
import { Download, FileText, Printer, ReceiptText, Tags } from 'lucide-react'
import { toast } from 'sonner'
import type { RowAction } from '@/components/data/data-table'
import { Button } from '@/components/ui/button'
import { errorText } from '@/lib/api/errors'
import { DOCUMENT_LABEL, downloadDocument, printDocument, type DocumentsBase, type OrderDocument } from '@/services/portal/documents'
import type { PharmacyOrder } from '@/types'
import { Section } from './order-detail-parts'
import { useStoreScope, type StoreKind } from './store-scope'
import { usePortalPermissions } from './usePortalPermissions'
import { useSessionStore } from '@/store/session.store'

/** Partner portal: its own routes; the KDC+ Store screens (admin): the admin documents routes. */
export const documentsBase = (kind: StoreKind): DocumentsBase => (kind === 'admin' ? '/admin/pharmacy' : '/pharmacy-portal')

const PACKED_ONWARD = ['packed', 'out_for_delivery', 'delivered']

/** Which documents exist at this stage: the slip and labels from packing (labels only with Rx lines), the invoice from delivery. */
export function documentsFor(o: Pick<PharmacyOrder, 'status' | 'rxRequired'>): { doc: OrderDocument; ready: boolean; hint: string }[] {
  const packed = PACKED_ONWARD.includes(o.status)
  return [
    { doc: 'packing-slip', ready: packed, hint: packed ? 'Pick list with batch, expiry and rack, delivery details and cash to collect.' : 'Available once the order is packed.' },
    ...(o.rxRequired ? [{ doc: 'label' as const, ready: packed, hint: packed ? 'One label per prescription medicine, 10 to an A4 sheet (99 × 57 mm).' : 'Available once the order is packed.' }] : []),
    { doc: 'invoice', ready: o.status === 'delivered', hint: o.status === 'delivered' ? 'The GST tax invoice for this order, in the store’s own series.' : 'Issued when the order is delivered.' },
  ]
}

const ICON: Record<OrderDocument, React.ComponentType<{ className?: string }>> = { invoice: ReceiptText, 'packing-slip': FileText, label: Tags }

const run = (task: () => Promise<void>) => task().catch((e) => toast.error(errorText(e)))

/** "Print packing slip" for packed orders in a list's row menu. */
export function packingSlipAction(o: PharmacyOrder, kind: StoreKind): RowAction[] {
  if (o.status !== 'packed') return []
  return [{ label: 'Print packing slip', icon: Printer, onSelect: () => void run(() => printDocument(documentsBase(kind), o.id, 'packing-slip')) }]
}

/** The order's documents, by stage: print (opens the PDF in a new tab) or download. */
export function OrderDocuments({ order }: { order: Pick<PharmacyOrder, 'id' | 'status' | 'rxRequired'> }) {
  const { kind } = useStoreScope()
  const base = documentsBase(kind)
  // The tax invoice needs billing.view on the portal (slip and labels: orders.view); KDC+ Store admins read it with pharmacy.view.
  const owner = useSessionStore((s) => s.session?.pharmacyRole === 'owner')
  const permissions = usePortalPermissions()
  const canInvoice = kind !== 'portal' || owner || Boolean(permissions?.includes('billing.view'))
  const [busy, setBusy] = useState<string | null>(null)
  if (order.status === 'cancelled') return null
  const go = (key: string, task: () => Promise<void>) => {
    setBusy(key)
    void run(task).finally(() => setBusy(null))
  }
  return (
    <Section icon={FileText} title="Documents" description="Packing slip and tax invoice">
      <ul className="divide-y divide-ink-50">
        {documentsFor(order).filter(({ doc }) => doc !== 'invoice' || canInvoice).map(({ doc, ready, hint }) => {
          const Icon = ICON[doc]
          return (
            <li key={doc} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 first:pt-0 last:pb-0">
              <div className="flex min-w-0 items-start gap-3">
                <Icon className={`mt-0.5 size-5 shrink-0 ${ready ? 'text-brand-600' : 'text-ink-300'}`} aria-hidden />
                <div className="min-w-0">
                  <p className={`text-body-sm font-medium ${ready ? 'text-ink-800' : 'text-ink-400'}`}>{DOCUMENT_LABEL[doc]}</p>
                  <p className="text-caption text-ink-500">{hint}</p>
                </div>
              </div>
              {ready ? (
                <div className="flex gap-1.5">
                  <Button variant="secondary" size="sm" disabled={busy !== null} onClick={() => go(`print:${doc}`, () => printDocument(base, order.id, doc))} aria-label={`Print ${DOCUMENT_LABEL[doc].toLowerCase()}`}>
                    <Printer />
                    Print
                  </Button>
                  <Button variant="ghost" size="sm" disabled={busy !== null} onClick={() => go(`download:${doc}`, () => downloadDocument(base, order.id, doc))} aria-label={`Download ${DOCUMENT_LABEL[doc].toLowerCase()}`}>
                    <Download />
                    {busy === `download:${doc}` ? 'Downloading…' : 'Download'}
                  </Button>
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
    </Section>
  )
}
