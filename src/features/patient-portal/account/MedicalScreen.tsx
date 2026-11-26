'use client'
/**
 * Medical information (the app's medical.tsx): what every doctor sees before a consultation
 * and the pharmacy checks against. One record per family member. The view shows what's
 * recorded and what's missing; Edit opens at the section that was chosen, offers one-tap
 * suggestions, checks the server's limits, and asks before losing unsaved changes.
 */
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Check, HeartPulse, Loader2, Pencil, Phone, Pill, Plus, Ruler, Scissors, ShieldCheck, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { cn } from '@/lib/utils'
import { listMembers, type MemberView } from '@/services/portal/patient'
import {
  EMERGENCY_RELATIONS,
  HEIGHT_CM,
  SUGGESTIONS,
  WEIGHT_KG,
  addEntry,
  bmi,
  displayBlood,
  essentials,
  formatMobile,
  getMedical,
  measureError,
  mobileError,
  nameError,
  normalizeMobile,
  parseMeasure,
  saveMedical,
  titleCase,
  type BmiBand,
  type MedicalListKey,
  type MedicalView,
} from '@/services/portal/patient-account'
import { Badge, CardSkeleton, EmptyState, PageHeader, Section } from '../ui/premium'
import { ChoiceChips, Field, MemberSwitcher, useUnsavedGuard } from '../common'
import { BLOOD_OPTIONS, serverErrors } from './forms'

type SectionKey = MedicalListKey | 'basics' | 'emergency'

const LISTS: { key: MedicalListKey; title: string; icon: React.ComponentType<{ className?: string }>; empty: string; placeholder: string }[] = [
  { key: 'allergies', title: 'Allergies', icon: AlertTriangle, empty: 'No allergies recorded. Add any medicine, food or substance you react to.', placeholder: 'Add an allergy' },
  { key: 'conditions', title: 'Existing conditions', icon: HeartPulse, empty: 'No conditions recorded', placeholder: 'Add a condition' },
  { key: 'medications', title: 'Current medication', icon: Pill, empty: 'No regular medicines recorded', placeholder: 'Add a medicine and its dose' },
  { key: 'surgeries', title: 'Previous surgeries', icon: Scissors, empty: 'No surgeries recorded', placeholder: 'Add a surgery and year' },
]
const BAND_TONE: Record<BmiBand, 'vital' | 'caution' | 'critical'> = { Underweight: 'caution', Healthy: 'vital', Overweight: 'caution', Obese: 'critical' }

export function MedicalScreen() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const members = useResource(listMembers)
  const self = members.data?.find((m) => m.isSelf) ?? members.data?.[0]
  const memberId = Number(params.get('member')) || self?.id || null
  const member = members.data?.find((m) => m.id === memberId) ?? null
  const fetchMedical = useCallback(() => (memberId ? getMedical(memberId) : Promise.resolve(null)), [memberId])
  const medical = useResource(fetchMedical, String(memberId))
  const [editing, setEditing] = useState<SectionKey | null>(null)
  const pick = (id: number) => {
    if (editing && !window.confirm('Discard your changes?')) return
    setEditing(null)
    router.replace(`${pathname}?member=${id}`, { scroll: false })
  }

  return (
    <>
      <PageHeader
        title="Medical information"
        subtitle="What every doctor sees before a consultation, and the pharmacy checks against."
        back={{ href: '/my/profile', label: 'Profile & family' }}
        actions={medical.data && !editing ? <Button className="shadow-cta" onClick={() => setEditing('basics')}><Pencil />Edit</Button> : null}
      />
      {members.data && members.data.length > 1 ? (
        <div className="mb-5">
          <MemberSwitcher members={members.data} value={memberId} onChange={pick} />
        </div>
      ) : null}
      {members.error || medical.error ? (
        <EmptyState icon={<HeartPulse />} title="Couldn’t load the medical information" body={members.error ?? medical.error ?? 'Check your connection and try again.'} action={<Button onClick={members.error ? members.reload : medical.reload}>Try again</Button>} />
      ) : !medical.data || !member || medical.loading ? (
        <div className="grid gap-5 lg:grid-cols-3">
          <CardSkeleton rows={4} className="lg:col-span-1" />
          <CardSkeleton rows={4} className="lg:col-span-2" />
          <CardSkeleton rows={3} className="lg:col-span-3" />
        </div>
      ) : editing ? (
        <MedicalEditor
          key={`${memberId}-${editing}`}
          member={member}
          medical={medical.data}
          focus={editing}
          onDone={(saved) => {
            setEditing(null)
            if (saved) medical.reload()
          }}
        />
      ) : (
        <MedicalView member={member} m={medical.data} onEdit={setEditing} />
      )}
    </>
  )
}

/* ================================================================ view */

function MedicalView({ member, m, onEdit }: { member: MemberView; m: MedicalView; onEdit: (s: SectionKey) => void }) {
  const list = essentials(m)
  const done = list.filter((e) => e.done).length
  const b = bmi(m.heightCm, m.weightKg, member.age)
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <Section className="lg:col-span-1">
        <p className="font-display text-title-sm font-bold text-ink-900">{member.name}</p>
        <p className="text-body-sm text-ink-500">{[member.isSelf ? 'You' : titleCase(member.relation), member.age != null ? `${member.age} yrs` : null].filter(Boolean).join(' · ')}</p>
        <p className="mt-4 flex items-start gap-2 rounded-tile bg-brand-50/70 p-3 text-caption text-brand-800">
          <ShieldCheck className="mt-px size-4 shrink-0" />
          Shared only with doctors you consult, and checked by the pharmacy.
        </p>
        <div className="mt-5 flex items-baseline justify-between">
          <p className="text-body-sm font-semibold text-ink-800">Essentials</p>
          <p className={cn('text-body-sm font-bold', done === list.length ? 'text-vital-700' : 'text-ink-500')}>{done} of {list.length}</p>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-50">
          <div className="h-full rounded-full bg-vital-500 transition-all" style={{ width: `${(done / list.length) * 100}%` }} />
        </div>
        <ul className="mt-3 space-y-2">
          {list.map((e) => (
            <li key={e.label} className="flex items-center gap-2 text-body-sm">
              {e.done ? <Check className="size-4 text-vital-600" /> : <span className="size-4 rounded-full border-2 border-ink-200" />}
              <span className={e.done ? 'text-ink-700' : 'text-ink-500'}>{e.label}</span>
              {!e.done ? (
                <button type="button" className="ml-auto text-caption font-semibold text-brand-700 hover:underline" onClick={() => onEdit(e.label === 'Emergency contact' ? 'emergency' : 'basics')}>
                  Add
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </Section>

      <Section className="lg:col-span-2" title={<span className="inline-flex items-center gap-2"><Ruler className="size-4 text-ink-400" />Vitals</span>} action={<Button variant="ghost" size="sm" onClick={() => onEdit('basics')}><Pencil />Edit</Button>}>
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'Blood group', value: displayBlood(m.bloodGroup) || '—', tone: 'text-critical-600' },
            { label: 'Height', value: m.heightCm != null ? `${m.heightCm} cm` : '—', tone: 'text-ink-900' },
            { label: 'Weight', value: m.weightKg != null ? `${m.weightKg} kg` : '—', tone: 'text-ink-900' },
          ].map((v) => (
            <div key={v.label} className="rounded-tile bg-ink-50/60 p-4">
              <p className={cn('tnum font-display text-title-md font-extrabold', v.tone)}>{v.value}</p>
              <p className="mt-1 text-caption text-ink-500">{v.label}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-body-sm text-ink-500">
          {b ? (
            <>
              BMI <span className="tnum font-semibold text-ink-800">{b.value}</span> <Badge tone={BAND_TONE[b.band]}>{b.band}</Badge>
              <span className="ml-1 text-caption text-ink-400">Asian adult ranges</span>
            </>
          ) : member.age != null && member.age < 18 ? (
            'BMI ranges are for adults.'
          ) : (
            'Add height and weight to see BMI.'
          )}
        </p>
      </Section>

      {LISTS.map((l) => {
        const items = m[l.key]
        const allergy = l.key === 'allergies'
        return (
          <section key={l.key} className={cn('rounded-card p-5 shadow-card sm:p-6', allergy ? 'bg-critical-50/60 ring-1 ring-inset ring-critical-100 lg:col-span-3' : 'bg-white')}>
            <div className="mb-3 flex items-center gap-2">
              <l.icon className={cn('size-4', allergy ? 'text-critical-600' : 'text-ink-400')} />
              <h2 className={cn('flex-1 font-display text-title-sm font-bold', allergy ? 'text-critical-800' : 'text-ink-900')}>
                {l.title}
                {items.length ? ` · ${items.length}` : ''}
              </h2>
              <Button variant="ghost" size="sm" onClick={() => onEdit(l.key)} aria-label={`Add or edit ${l.title.toLowerCase()}`}>
                <Plus />
                Add
              </Button>
            </div>
            {items.length ? (
              <ul className="flex flex-wrap gap-2">
                {items.map((i) => (
                  <li key={i} className={cn('rounded-full px-3 py-1 text-body-sm font-medium', allergy ? 'bg-white text-critical-800 ring-1 ring-critical-200' : 'bg-ink-50 text-ink-800')}>
                    {i}
                  </li>
                ))}
              </ul>
            ) : (
              <p className={cn('text-body-sm', allergy ? 'text-critical-700/80' : 'text-ink-400')}>{l.empty}</p>
            )}
            {allergy ? <p className="mt-3 text-caption text-critical-700/80">Shown to every doctor you consult and printed on every prescription.</p> : null}
          </section>
        )
      })}

      <Section className="lg:col-span-2" title="Emergency contact" action={<Button variant="ghost" size="sm" onClick={() => onEdit('emergency')}><Pencil />{m.emergencyContact ? 'Edit' : 'Add'}</Button>}>
        {m.emergencyContact ? (
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-full bg-brand-50 text-brand-700"><Phone className="size-5" /></span>
            <div className="min-w-0">
              <p className="truncate text-body font-semibold text-ink-900">{m.emergencyContact.name}</p>
              <p className="tnum truncate text-body-sm text-ink-500">{[m.emergencyContact.relation, formatMobile(m.emergencyContact.mobile)].filter(Boolean).join(' · ')}</p>
            </div>
            <a href={`tel:+91${m.emergencyContact.mobile}`} className="ml-auto text-body-sm font-semibold text-brand-700 hover:underline">Call</a>
          </div>
        ) : (
          <button type="button" onClick={() => onEdit('emergency')} className="text-body-sm font-semibold text-brand-700 hover:underline">
            Add someone we can call in an emergency
          </button>
        )}
      </Section>
    </div>
  )
}

/* ================================================================ editor */

interface Draft {
  bloodGroup: string
  height: string
  weight: string
  allergies: string[]
  conditions: string[]
  medications: string[]
  surgeries: string[]
  eName: string
  eRelation: string
  eMobile: string
}
const toDraft = (m: MedicalView): Draft => ({
  bloodGroup: m.bloodGroup ?? '',
  height: m.heightCm != null ? String(m.heightCm) : '',
  weight: m.weightKg != null ? String(m.weightKg) : '',
  allergies: m.allergies,
  conditions: m.conditions,
  medications: m.medications,
  surgeries: m.surgeries,
  eName: m.emergencyContact?.name ?? '',
  eRelation: m.emergencyContact?.relation ?? '',
  eMobile: m.emergencyContact?.mobile ?? '',
})

function MedicalEditor({ member, medical, focus, onDone }: { member: MemberView; medical: MedicalView; focus: SectionKey; onDone: (saved: boolean) => void }) {
  const [initial] = useState(() => toDraft(medical))
  const [d, setD] = useState(initial)
  const [tried, setTried] = useState(false)
  const [server, setServer] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const dirty = JSON.stringify(d) !== JSON.stringify(initial)
  useUnsavedGuard(dirty)

  useEffect(() => {
    document.getElementById(`med-${focus}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [focus])

  const local = {
    height: measureError(d.height, HEIGHT_CM, 'cm'),
    weight: measureError(d.weight, WEIGHT_KG, 'kg'),
    eName: d.eName.trim() ? nameError(d.eName) : d.eMobile.trim() ? 'Enter the contact’s name' : null,
    eMobile: d.eMobile.trim() ? mobileError(d.eMobile) : d.eName.trim() ? 'Enter the contact’s mobile number' : null,
    eRelation: d.eName.trim() && d.eRelation.trim().length < 2 ? 'Choose how they’re related' : null,
  }
  const errors = { ...(tried ? local : {}), ...server }

  const save = async () => {
    setTried(true)
    if (Object.values(local).some(Boolean)) return
    setBusy(true)
    try {
      await saveMedical(member.id, {
        bloodGroup: d.bloodGroup || null,
        heightCm: parseMeasure(d.height),
        weightKg: parseMeasure(d.weight),
        allergies: d.allergies,
        conditions: d.conditions,
        medications: d.medications,
        surgeries: d.surgeries,
        emergencyContact: d.eName.trim() && d.eMobile.trim() ? { name: d.eName.trim(), relation: d.eRelation.trim(), mobile: normalizeMobile(d.eMobile) } : null,
      })
      toast.success('Medical details saved')
      onDone(true)
    } catch (e) {
      setServer(serverErrors(e))
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
      className="space-y-5 pb-24"
    >
      <Section title={`Editing ${member.isSelf ? 'your' : `${member.name.split(' ')[0]}’s`} medical information`} description="Changes are saved together when you press Save.">
        <div id="med-basics" className="grid gap-5 sm:grid-cols-2">
          <Field id="md-blood" label="Blood group" className="sm:col-span-2">
            <ChoiceChips label="Blood group" options={BLOOD_OPTIONS} value={d.bloodGroup} onChange={(bloodGroup) => setD({ ...d, bloodGroup })} allowClear />
          </Field>
          <Field id="md-h" label="Height (cm)" error={errors.height} hint={`${HEIGHT_CM.min}–${HEIGHT_CM.max} cm`}>
            <Input id="md-h" inputMode="decimal" className="tnum h-10" value={d.height} onChange={(e) => setD({ ...d, height: e.target.value })} placeholder="172" aria-invalid={Boolean(errors.height)} />
          </Field>
          <Field id="md-w" label="Weight (kg)" error={errors.weight} hint={`${WEIGHT_KG.min}–${WEIGHT_KG.max} kg`}>
            <Input id="md-w" inputMode="decimal" className="tnum h-10" value={d.weight} onChange={(e) => setD({ ...d, weight: e.target.value })} placeholder="68.5" aria-invalid={Boolean(errors.weight)} />
          </Field>
        </div>
      </Section>
      {LISTS.map((l) => (
        <Section key={l.key} title={l.title}>
          <div id={`med-${l.key}`}>
            <EditList listKey={l.key} items={d[l.key]} placeholder={l.placeholder} autoFocus={focus === l.key} critical={l.key === 'allergies'} onChange={(items) => setD({ ...d, [l.key]: items })} />
          </div>
        </Section>
      ))}
      <Section title="Emergency contact" description="Someone we can call in an emergency.">
        <div id="med-emergency" className="grid gap-4 sm:grid-cols-2">
          <Field id="md-en" label="Name" error={errors.eName}>
            <Input id="md-en" className="h-10" value={d.eName} onChange={(e) => setD({ ...d, eName: e.target.value })} placeholder="Priya Sharma" aria-invalid={Boolean(errors.eName)} autoFocus={focus === 'emergency'} maxLength={120} />
          </Field>
          <Field id="md-em" label="Mobile number" error={errors.eMobile}>
            <Input id="md-em" inputMode="numeric" className="tnum h-10" value={d.eMobile} onChange={(e) => setD({ ...d, eMobile: normalizeMobile(e.target.value).slice(0, 10) })} placeholder="98661 20945" aria-invalid={Boolean(errors.eMobile)} />
          </Field>
          <Field id="md-er" label="Relationship" error={errors.eRelation} className="sm:col-span-2">
            <ChoiceChips label="Relationship" options={EMERGENCY_RELATIONS.map((r) => ({ value: r, label: r }))} value={d.eRelation} onChange={(eRelation) => setD({ ...d, eRelation })} />
          </Field>
          {d.eName || d.eMobile ? (
            <button type="button" className="justify-self-start text-caption font-semibold text-critical-700 hover:underline" onClick={() => setD({ ...d, eName: '', eMobile: '', eRelation: '' })}>
              Remove emergency contact
            </button>
          ) : null}
        </div>
      </Section>
      <div className="sticky bottom-4 z-10 flex items-center justify-between gap-3 rounded-card bg-white/95 p-4 shadow-lift ring-1 ring-ink-100 backdrop-blur">
        <p className="text-body-sm text-ink-500">{dirty ? 'You have unsaved changes' : 'No changes yet'}</p>
        <div className="flex gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => (!dirty || window.confirm('Discard your changes?')) && onDone(false)}>Cancel</Button>
          <Button type="submit" className="shadow-cta" disabled={busy || !dirty}>
            {busy ? <Loader2 className="animate-spin" /> : <Check />}Save
          </Button>
        </div>
      </div>
    </form>
  )
}

function EditList({ listKey, items, placeholder, onChange, autoFocus, critical }: { listKey: MedicalListKey; items: string[]; placeholder: string; onChange: (v: string[]) => void; autoFocus?: boolean; critical?: boolean }) {
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const add = (raw: string) => {
    const r = addEntry(items, raw)
    setError(r.error)
    if (!r.error) {
      onChange(r.list)
      setText('')
    }
  }
  const open = SUGGESTIONS[listKey].filter((s) => !items.some((v) => v.toLowerCase() === s.toLowerCase()))
  return (
    <div className="space-y-3">
      {items.length ? (
        <ul className="flex flex-wrap gap-2">
          {items.map((i) => (
            <li key={i} className={cn('inline-flex items-center gap-1 rounded-full py-1 pr-1 pl-3 text-body-sm font-medium', critical ? 'bg-critical-50 text-critical-800 ring-1 ring-critical-200' : 'bg-brand-50 text-brand-800')}>
              {i}
              <button type="button" onClick={() => onChange(items.filter((x) => x !== i))} className="grid size-6 place-items-center rounded-full hover:bg-white/70" aria-label={`Remove ${i}`}>
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex gap-2">
        <Input
          aria-label={placeholder}
          className="h-10"
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => {
            setText(e.target.value)
            setError(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add(text)
            }
          }}
          placeholder={placeholder}
          aria-invalid={Boolean(error)}
        />
        <Button variant="secondary" className="h-10" onClick={() => add(text)} disabled={!text.trim()}>
          <Plus />
          Add
        </Button>
      </div>
      {error ? <p className="text-caption text-critical-700" role="alert">{error}</p> : null}
      {open.length ? (
        <div>
          <p className="mb-1.5 text-caption text-ink-400">Common</p>
          <div className="flex flex-wrap gap-1.5">
            {open.map((s) => (
              <button key={s} type="button" onClick={() => add(s)} className="rounded-full bg-white px-2.5 py-1 text-caption font-medium text-ink-600 ring-1 ring-inset ring-ink-100 hover:bg-ink-50 hover:text-ink-900">
                + {s}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
