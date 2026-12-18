'use client'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { addDays, today } from '@/features/labs/shared'
import type { HospitalPeriod } from '@/services/hospital.service'

export const periodQuery = (p: HospitalPeriod) => `from=${p.from}&to=${p.to}`
export const lastDays = (n: number): HospitalPeriod => ({ from: addDays(today(), 1 - n), to: today() })

/** From and to dates (both included). The server takes at most 92 days. */
export function PeriodPicker({ value, onChange }: { value: HospitalPeriod; onChange: (p: HospitalPeriod) => void }) {
  return (
    <div className="mb-4 flex flex-wrap items-end gap-2">
      <div>
        <Label htmlFor="hp-from">From</Label>
        <Input id="hp-from" type="date" value={value.from} max={value.to} onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })} className="w-[160px]" />
      </div>
      <div>
        <Label htmlFor="hp-to">To</Label>
        <Input id="hp-to" type="date" value={value.to} min={value.from} onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })} className="w-[160px]" />
      </div>
      {[1, 7, 30, 90].map((n) => <Button key={n} variant="ghost" size="sm" onClick={() => onChange(lastDays(n))}>{n === 1 ? 'Today' : `Last ${n} days`}</Button>)}
    </div>
  )
}
