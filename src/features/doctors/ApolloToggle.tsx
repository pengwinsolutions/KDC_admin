'use client'
import { useState } from 'react'
import { Hospital } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { act } from '@/lib/task'
import { cn } from '@/lib/utils'
import { updateDoctor } from '@/services/doctors.service'
import { can } from '@/store/session.store'

/**
 * Whether the doctor is an Apollo doctor (PATCH /admin/doctors/:id {isApollo}). The patient apps
 * show Apollo doctors on their own card. Used on the application review and the doctor profile.
 */
export function ApolloToggle({ userId, value, onChanged, className }: { userId: string; value: boolean; onChanged?: () => void; className?: string }) {
  const [busy, setBusy] = useState(false)
  const editable = can('doctors.edit')
  const set = async (next: boolean) => {
    setBusy(true)
    try {
      await act(() => updateDoctor(userId, { isApollo: next }), next ? 'Marked as an Apollo doctor' : 'No longer an Apollo doctor')
      onChanged?.()
    } finally {
      setBusy(false)
    }
  }
  return (
    <label className={cn('flex items-center justify-between gap-3 rounded-tile bg-ink-50 px-3.5 py-2.5', className)}>
      <span className="flex min-w-0 items-center gap-2.5">
        <Hospital className="size-4 shrink-0 text-brand-600" />
        <span className="min-w-0">
          <span className="block text-body-sm font-semibold text-ink-900">Apollo doctor</span>
          <span className="block text-caption text-ink-500">Shown on a separate Apollo card in the patient apps</span>
        </span>
      </span>
      <Switch
        checked={value}
        disabled={busy || !editable}
        onCheckedChange={(v) => void set(v)}
        aria-label="Apollo doctor"
        title={editable ? undefined : 'Needs the doctors edit permission'}
      />
    </label>
  )
}
