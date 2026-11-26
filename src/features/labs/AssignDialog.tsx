'use client'
import { useCallback, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { cn } from '@/lib/utils'
import { getRoster } from '@/services/portal/labs'

/**
 * Picks an active field agent of the booking's city, showing their workload
 * (jobs on the collection day, and jobs still open). The server checks the guards.
 */
export function AssignDialog({ open, onOpenChange, title, description, city, date, current, onAssign, submitLabel = 'Assign' }: {
  open: boolean
  onOpenChange: (o: boolean) => void
  title: string
  description?: string
  city: string
  date: string
  current?: string | null
  onAssign: (agentCode: string) => Promise<void>
  submitLabel?: string
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <Body title={title} description={description} city={city} date={date} current={current} onAssign={onAssign} onClose={() => onOpenChange(false)} submitLabel={submitLabel} /> : null}
    </Dialog>
  )
}

function Body({ title, description, city: initialCity, date, current, onAssign, onClose, submitLabel }: { title: string; description?: string; city: string; date: string; current?: string | null; onAssign: (agentCode: string) => Promise<void>; onClose: () => void; submitLabel: string }) {
  const [city, setCity] = useState(initialCity)
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState('')
  const [busy, setBusy] = useState(false)
  // Only agents who collect samples (delivery-only agents are refused by the server).
  const fetchRoster = useCallback(() => getRoster({ city: city.trim() || undefined, status: 'active', date, service: 'sample_collection' }), [city, date])
  const roster = useResource(fetchRoster, `${city}|${date}`)
  const rows = (roster.data ?? []).filter((a) => !q || `${a.name} ${a.code}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.jobsOnDate - b.jobsOnDate || a.activeJobs - b.activeJobs)

  async function submit() {
    if (!picked) return
    setBusy(true)
    try {
      await onAssign(picked)
      onClose()
    } catch {
      setBusy(false)
    }
  }

  return (
    <DialogContent title={title} description={description} className="max-w-lg">
      <DialogBody>
        <div className="grid grid-cols-2 gap-2 pb-2">
          <div>
            <Label htmlFor="ag-city">City</Label>
            <Input id="ag-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Any city" />
          </div>
          <div>
            <Label htmlFor="ag-q">Search</Label>
            <Input id="ag-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or code" />
          </div>
        </div>
        <p className="mb-1 text-caption text-ink-400">Active agents, least busy first. Workload is for {date}.</p>
        <div role="radiogroup" aria-label="Field agent" className="space-y-1.5 pb-2">
          {roster.loading && !roster.data ? (
            Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)
          ) : roster.error ? (
            <p className="text-caption text-critical-700">{roster.error}</p>
          ) : rows.length === 0 ? (
            <p className="py-6 text-center text-body-sm text-ink-500">No active agents{city ? ` in ${city}` : ''}. Register one under Labs → Field agents.</p>
          ) : (
            rows.map((a) => (
              <button key={a.code} type="button" role="radio" aria-checked={picked === a.code} onClick={() => setPicked(a.code)} className={cn('flex w-full items-center justify-between gap-3 rounded-chip px-3 py-2 text-left ring-1 ring-inset', picked === a.code ? 'bg-brand-50 ring-2 ring-brand-600' : 'ring-ink-100 hover:bg-ink-50')}>
                <span className="min-w-0">
                  <span className="block truncate text-body-sm font-medium text-ink-800">
                    {a.name}
                    {current === a.code ? <span className="ml-1.5 text-caption font-normal text-ink-400">(current)</span> : null}
                  </span>
                  <span className="tnum block truncate text-caption text-ink-400">{a.code} · {a.city ?? 'No city'}</span>
                </span>
                <span className="tnum shrink-0 text-right text-caption text-ink-600">
                  <span className={cn('block font-medium', a.jobsOnDate >= 6 && 'text-caution-700')}>{a.jobsOnDate} job{a.jobsOnDate === 1 ? '' : 's'} that day</span>
                  <span className="block text-ink-400">{a.activeJobs} open</span>
                </span>
              </button>
            ))
          )}
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button onClick={submit} disabled={!picked || busy || picked === current}>{busy ? 'Assigning…' : submitLabel}</Button>
      </DialogFooter>
    </DialogContent>
  )
}
