'use client'
/** "+ New order" (the app's Orders header button and sheet): medicines or a lab test, or a prescription to order from. */
import Link from 'next/link'
import { useState } from 'react'
import { ChevronRight, FlaskConical, Pill, Plus, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent } from '@/components/ui/dialog'
import { useResource } from '@/hooks/useResource'
import { cn } from '@/lib/utils'
import { getPatientConfig } from '@/services/portal/patient-labs'

/** Hidden when both the pharmacy and diagnostics are switched off. */
export function NewOrderButton() {
  const [open, setOpen] = useState(false)
  const config = useResource(getPatientConfig)
  const features = config.data?.features ?? {}
  const pharmacyOn = features.pharmacy !== false
  const diagnosticsOn = features.diagnostics !== false
  if (!pharmacyOn && !diagnosticsOn) return null
  const close = () => setOpen(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button size="lg" className="shadow-cta" onClick={() => setOpen(true)}>
        <Plus />
        New order
      </Button>
      <DialogContent title="New order" description="What would you like to order?" className="max-w-md">
        <DialogBody className="space-y-2.5 pb-5">
          <div className={cn('grid gap-2.5', pharmacyOn && diagnosticsOn && 'grid-cols-2')}>
            {pharmacyOn ? <OrderCard href="/my/pharmacy" onPick={close} icon={Pill} title="Order medicines" body="From trusted pharmacies" tone="brand" /> : null}
            {diagnosticsOn ? <OrderCard href="/my/lab-tests" onPick={close} icon={FlaskConical} title="Book a test" body="Collected at home" tone="vital" /> : null}
          </div>
          {pharmacyOn ? (
            <Link href="/my/pharmacy/prescription" onClick={close} className="flex items-center gap-3 rounded-card bg-white px-4 py-3 ring-1 ring-ink-100 ring-inset transition-colors hover:bg-ink-50/60 focus-visible:outline-2 focus-visible:outline-brand-600">
              <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-brand-50 text-brand-600">
                <Upload className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-body-sm font-bold text-ink-900">Upload a prescription</span>
                <span className="block text-caption text-ink-500">We’ll prepare the order from it</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-ink-300" aria-hidden />
            </Link>
          ) : null}
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}

function OrderCard({ href, onPick, icon: Icon, title, body, tone }: { href: string; onPick: () => void; icon: React.ComponentType<{ className?: string }>; title: string; body: string; tone: 'brand' | 'vital' }) {
  return (
    <Link
      href={href}
      onClick={onPick}
      className={cn(
        'group relative flex min-h-[150px] flex-col overflow-hidden rounded-card p-4 text-white shadow-card transition-all hover:-translate-y-0.5 hover:shadow-lift focus-visible:outline-2 focus-visible:outline-offset-2',
        tone === 'brand' ? 'bg-gradient-to-br from-brand-600 to-brand-800 focus-visible:outline-brand-600' : 'bg-gradient-to-br from-vital-600 to-vital-700 focus-visible:outline-vital-600',
      )}
    >
      <span className="pointer-events-none absolute -top-7 -right-7 size-24 rounded-full bg-white/10" aria-hidden />
      <span className="flex items-center justify-between">
        <span className="grid size-10 place-items-center rounded-[12px] bg-white/20">
          <Icon className="size-5" />
        </span>
        <span className="grid size-7 place-items-center rounded-full bg-white">
          <ChevronRight className={cn('size-4 transition-transform group-hover:translate-x-0.5', tone === 'brand' ? 'text-brand-700' : 'text-vital-700')} aria-hidden />
        </span>
      </span>
      <span className="min-h-2.5 flex-1" />
      <span className="font-display text-body-lg font-bold">{title}</span>
      <span className="mt-0.5 text-caption text-white/80">{body}</span>
    </Link>
  )
}
