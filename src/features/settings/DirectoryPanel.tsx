'use client'
import { Eye, EyeOff, Pencil, Plus } from 'lucide-react'
import { EmptyState, ErrorState, SectionTitle, StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { api } from '@/lib/api/http'
import { act } from '@/lib/task'
import { openForm } from '@/store/overlay.store'
import { can } from '@/store/session.store'

interface Specialty { id: number; name: string; slug: string; practitionerTitle: string; icon: string; sort: number; active: boolean }
interface Council { id: number; name: string; state: string | null; active: boolean }

const listSpecialties = () => api.get<Specialty[]>('/admin/specialties')
const listCouncils = () => api.get<Council[]>('/admin/councils')

/**
 * Settings → Specialties & councils: the departments patients browse and doctors apply under, and the medical
 * councils doctors register with. Hiding one keeps every doctor and booking that uses it.
 */
export function DirectoryPanel() {
  const specialties = useResource(listSpecialties)
  const councils = useResource(listCouncils)
  const editable = can('settings.edit')

  const specialtyForm = (s?: Specialty) =>
    openForm<{ name: string; practitionerTitle: string; sort: number }>({
      title: s ? `Edit ${s.name}` : 'Add a specialty',
      description: s ? 'The web address (slug) stays the same, so existing links and filters keep working.' : 'Patients see it in Find a doctor; doctors can choose it in their application.',
      fields: [
        { name: 'name', label: 'Name', required: true, full: true, placeholder: 'e.g. Cardiology' },
        { name: 'practitionerTitle', label: 'Doctor title', required: true, placeholder: 'e.g. Cardiologist' },
        { name: 'sort', label: 'Order', type: 'number', hint: 'Lower numbers show first.' },
      ],
      initial: s ? { name: s.name, practitionerTitle: s.practitionerTitle, sort: s.sort } : { sort: 1000 },
      submitLabel: s ? 'Save' : 'Add',
      onSubmit: async (v) => {
        const body = { name: v.name, practitionerTitle: v.practitionerTitle, sort: Number(v.sort) || 0 }
        await act(() => (s ? api.patch(`/admin/specialties/${s.id}`, body) : api.post('/admin/specialties', body)), s ? 'Specialty saved' : 'Specialty added')
        specialties.reload()
      },
    })

  const councilForm = (c?: Council) =>
    openForm<{ name: string; state: string }>({
      title: c ? `Edit ${c.name}` : 'Add a medical council',
      fields: [
        { name: 'name', label: 'Name', required: true, full: true, placeholder: 'e.g. Telangana State Medical Council' },
        { name: 'state', label: 'State', placeholder: 'Leave empty for a national council' },
      ],
      initial: c ? { name: c.name, state: c.state ?? '' } : {},
      submitLabel: c ? 'Save' : 'Add',
      onSubmit: async (v) => {
        const body = { name: v.name, state: v.state?.trim() || null }
        await act(() => (c ? api.patch(`/admin/councils/${c.id}`, body) : api.post('/admin/councils', body)), c ? 'Council saved' : 'Council added')
        councils.reload()
      },
    })

  const toggle = async (kind: 'specialties' | 'councils', id: number, active: boolean, reload: () => void) => {
    await act(() => api.patch(`/admin/${kind}/${id}`, { active }), active ? 'Shown again' : 'Hidden')
    reload()
  }

  return (
    <div className="space-y-6">
      <section>
        <div className="flex items-center justify-between gap-2">
          <SectionTitle className="mt-0">Specialties</SectionTitle>
          {editable ? <Button size="sm" onClick={() => specialtyForm()}><Plus />Add</Button> : null}
        </div>
        <p className="mb-2 text-caption text-ink-400">Hidden ones disappear from the apps; doctors and bookings that use them are kept.</p>
        {specialties.error ? <ErrorState message={specialties.error} onRetry={specialties.reload} /> : !specialties.data ? <Skeleton className="h-40" /> : !specialties.data.length ? <EmptyState title="No specialties" body="Add the first one." /> : (
          <ul className="divide-y divide-ink-50">
            {specialties.data.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-body-sm">
                <span className="min-w-0"><span className="font-medium text-ink-800">{s.name}</span> <span className="text-ink-400">· {s.practitionerTitle} · order {s.sort}</span></span>
                <span className="flex shrink-0 items-center gap-1">
                  {s.active ? null : <StatusBadge status="hidden" label="Hidden" />}
                  {editable ? <Button variant="ghost" size="sm" onClick={() => specialtyForm(s)} aria-label={`Edit ${s.name}`}><Pencil /></Button> : null}
                  {editable ? <Button variant="ghost" size="sm" onClick={() => toggle('specialties', s.id, !s.active, specialties.reload)} aria-label={s.active ? `Hide ${s.name}` : `Show ${s.name}`}>{s.active ? <EyeOff /> : <Eye />}</Button> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <div className="flex items-center justify-between gap-2">
          <SectionTitle className="mt-0">Medical councils</SectionTitle>
          {editable ? <Button size="sm" onClick={() => councilForm()}><Plus />Add</Button> : null}
        </div>
        <p className="mb-2 text-caption text-ink-400">Doctors pick their council in the application; the review checks their registration against it.</p>
        {councils.error ? <ErrorState message={councils.error} onRetry={councils.reload} /> : !councils.data ? <Skeleton className="h-40" /> : !councils.data.length ? <EmptyState title="No councils" body="Add the first one." /> : (
          <ul className="divide-y divide-ink-50">
            {councils.data.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2 text-body-sm">
                <span className="min-w-0"><span className="font-medium text-ink-800">{c.name}</span>{c.state ? <span className="text-ink-400"> · {c.state}</span> : null}</span>
                <span className="flex shrink-0 items-center gap-1">
                  {c.active ? null : <StatusBadge status="hidden" label="Hidden" />}
                  {editable ? <Button variant="ghost" size="sm" onClick={() => councilForm(c)} aria-label={`Edit ${c.name}`}><Pencil /></Button> : null}
                  {editable ? <Button variant="ghost" size="sm" onClick={() => toggle('councils', c.id, !c.active, councils.reload)} aria-label={c.active ? `Hide ${c.name}` : `Show ${c.name}`}>{c.active ? <EyeOff /> : <Eye />}</Button> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
