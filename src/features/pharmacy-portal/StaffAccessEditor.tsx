'use client'
import { useId, useMemo } from 'react'
import { Check, Lock, RotateCcw } from 'lucide-react'
import { StatusBadge } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { accessDiff } from '@/lib/access'
import { cn } from '@/lib/utils'
import { AccessMatrix } from '../admin-users/AccessMatrix'
import { DESIGNATIONS, PORTAL_CATALOG, PORTAL_GROUPS, ROLE_PRESETS, normalise, permissionLabel, presetLabel, presetOf, sameSet } from './permissions'

/** An employee's access as the editor holds it: the preset, whether it's customised, and the effective set. */
export interface AccessDraft {
  preset: string
  custom: boolean
  permissions: string[]
}

export const draftOf = (r: { preset: string | null; customPermissions: boolean; permissions: string[] }): AccessDraft => ({ preset: presetOf(r.preset).key, custom: r.customPermissions, permissions: normalise(r.permissions) })
export const presetDraft = (preset: string): AccessDraft => ({ preset, custom: false, permissions: presetOf(preset).permissions })

/** Whether two drafts would save the same thing (custom with the preset's exact set still differs: it stops following the preset). */
export const sameDraft = (a: AccessDraft, b: AccessDraft) => a.preset === b.preset && a.custom === b.custom && sameSet(a.permissions, b.permissions)

/** What saving the draft sends: the preset, and the custom set or null (the preset's defaults). */
export const accessInput = (d: AccessDraft) => ({ preset: d.preset, permissions: d.custom ? d.permissions : null })

const SENSITIVE = new Set(['staff.edit', 'inventory.costs', 'finance.edit', 'settings.approve', 'purchasing.approve'])

/**
 * The Partner portal's access editor: a role preset picker and the module ×
 * View / Edit / Approve matrix (with the extras), in the admin access page's look.
 * Choosing a preset follows its defaults; ticking anything makes it custom
 * ("Reset to role defaults" goes back). `baseline` (what's saved) marks pending
 * changes and gives the +n / −n summary. `limitTo`: a manager who isn't the owner
 * can only hand out (or take away) what they hold; the rest is locked.
 */
export function StaffAccessEditor({ value, onChange, baseline, limitTo, disabled }: { value: AccessDraft; onChange: (next: AccessDraft) => void; baseline?: AccessDraft; limitTo?: readonly string[] | null; disabled?: boolean }) {
  const base = useId()
  const set = useMemo(() => new Set(value.permissions), [value.permissions])
  const saved = useMemo(() => (baseline ? new Set(baseline.permissions) : undefined), [baseline])
  const locked = useMemo(() => (limitTo ? new Set(PORTAL_CATALOG.flatMap((m) => [...Object.values(m.grid), ...m.extras.map((e) => e.slug)]).filter((s) => !limitTo.includes(s))) : undefined), [limitTo])
  const preset = presetOf(value.preset)
  const fromPreset = accessDiff(preset.permissions, value.permissions)
  const pending = baseline ? accessDiff(baseline.permissions, value.permissions) : null
  // A preset can be chosen only when switching to it changes nothing the editor can't change.
  const reachable = (p: (typeof ROLE_PRESETS)[number]) => !limitTo || accessDiff(value.permissions, p.permissions).added.concat(accessDiff(value.permissions, p.permissions).removed).every((s) => limitTo.includes(s))

  const pick = (key: string) => onChange(presetDraft(key))
  const edit = (next: Set<string>) => {
    const permissions = normalise(next)
    onChange({ preset: value.preset, custom: !sameSet(permissions, preset.permissions), permissions })
  }

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-body-sm font-semibold text-ink-800">Role preset</legend>
        <div role="radiogroup" aria-label="Role preset" className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {ROLE_PRESETS.map((p) => {
            const active = p.key === value.preset
            const can = reachable(p)
            return (
              <button
                key={p.key}
                type="button"
                role="radio"
                aria-checked={active}
                aria-describedby={`${base}-${p.key}`}
                disabled={disabled || !can}
                onClick={() => pick(p.key)}
                title={!can ? 'This preset includes access you don’t have yourself' : undefined}
                className={cn(
                  'flex min-h-[76px] flex-col items-start gap-0.5 rounded-chip px-3 py-2 text-left ring-1 ring-inset transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-50',
                  active ? 'bg-brand-50 ring-brand-300' : 'bg-white ring-ink-100 hover:bg-ink-50',
                )}
              >
                <span className="flex w-full items-center justify-between gap-2 text-body-sm font-medium text-ink-800">
                  {p.label}
                  {active ? <Check className="size-4 text-brand-700" aria-hidden /> : !can ? <Lock className="size-3.5 text-ink-300" aria-hidden /> : <span className="text-micro font-normal text-ink-400">{p.permissions.length}</span>}
                </span>
                <span id={`${base}-${p.key}`} className="text-caption text-ink-500">{p.description}</span>
              </button>
            )
          })}
        </div>
      </fieldset>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-body-sm font-semibold text-ink-800">Access</h3>
            {value.custom ? <StatusBadge label="Custom access" tone="info" /> : <StatusBadge label="Role defaults" tone="neutral" />}
            <span className="text-caption text-ink-400">
              {value.custom ? `Based on ${preset.label}: +${fromPreset.added.length} / −${fromPreset.removed.length}` : `Follows ${preset.label}, including later changes to it`}
            </span>
          </div>
          <Button type="button" variant="ghost" size="sm" disabled={disabled || !value.custom || !reachable(preset)} onClick={() => pick(value.preset)}>
            <RotateCcw />
            Reset to role defaults
          </Button>
        </div>
        {limitTo ? (
          <p className="mb-2 flex items-center gap-2 rounded-chip bg-ink-50 px-3 py-2 text-caption text-ink-600">
            <Lock className="size-3.5" />
            You can give or take away only access you have yourself. Ask the owner for the rest.
          </p>
        ) : null}
        <div className="rounded-chip p-3 ring-1 ring-ink-100 ring-inset">
          <AccessMatrix
            catalog={PORTAL_CATALOG}
            groups={PORTAL_GROUPS}
            value={set}
            baseline={saved}
            onChange={disabled ? undefined : edit}
            readOnly={disabled}
            privileged={SENSITIVE}
            privilegedLabel="Sensitive: staff management, purchase costs, money or approvals"
            locked={locked}
            lockedHint="You don’t have this access yourself."
          />
        </div>
        <p className="mt-2 text-caption text-ink-400">
          Edit and Approve include View. The owner always has everything.
          {pending && (pending.added.length || pending.removed.length) ? (
            <span className="ml-1">
              Unsaved: <span className="font-medium text-vital-700">+{pending.added.length}</span> / <span className="font-medium text-critical-700">−{pending.removed.length}</span>.
            </span>
          ) : null}
        </p>
      </div>
    </div>
  )
}

/** "Can now" / "No longer" lists for the review step. */
export function AccessChanges({ from, to }: { from: AccessDraft; to: AccessDraft }) {
  const { added, removed } = accessDiff(from.permissions, to.permissions)
  const list = (xs: string[]) => (xs.length > 8 ? `${xs.slice(0, 8).map(permissionLabel).join(', ')} and ${xs.length - 8} more` : xs.map(permissionLabel).join(', '))
  return (
    <div className="space-y-1.5 text-body-sm">
      {to.preset !== from.preset ? <p><span className="font-medium text-ink-800">Role preset:</span> {presetLabel(from.preset)} → {presetLabel(to.preset)}</p> : null}
      {to.custom !== from.custom ? <p className="text-ink-600">{to.custom ? 'Custom access: it no longer follows the preset.' : `Back to ${presetLabel(to.preset)} defaults, followed from now on.`}</p> : null}
      {added.length ? <p><span className="font-medium text-vital-700">Can now (+{added.length}):</span> {list(added)}</p> : null}
      {removed.length ? <p><span className="font-medium text-critical-700">No longer (−{removed.length}):</span> {list(removed)}</p> : null}
      {!to.permissions.length ? <p className="rounded-chip bg-caution-50 px-3 py-2 text-caption text-caution-700">With nothing ticked they can sign in but can’t open any of the store’s pages.</p> : null}
    </div>
  )
}

/** Designation and pharmacist registration, as edited in the invite and access dialogs. */
export interface ProfileDraft {
  designation: string
  pharmacistRegNo: string
  regCouncil: string
  regValidUntil: string
}

export const profileOf = (r?: { designation: string | null; pharmacistRegNo: string | null; regCouncil: string | null; regValidUntil: string | null } | null): ProfileDraft => ({
  designation: r?.designation ?? '',
  pharmacistRegNo: r?.pharmacistRegNo ?? '',
  regCouncil: r?.regCouncil ?? '',
  regValidUntil: r?.regValidUntil ?? '',
})

/** The fields that changed, trimmed (empty → null), for PATCH …/profile. */
export function profilePatch(from: ProfileDraft, to: ProfileDraft) {
  const out: Record<string, string | null> = {}
  for (const k of ['designation', 'pharmacistRegNo', 'regCouncil', 'regValidUntil'] as const) {
    const a = from[k].trim()
    const b = to[k].trim()
    if (a !== b) out[k] = b || null
  }
  return out
}

/** Problems to show inline (the server checks too). */
export function profileErrors(p: ProfileDraft): Partial<Record<keyof ProfileDraft, string>> {
  const e: Partial<Record<keyof ProfileDraft, string>> = {}
  if (p.pharmacistRegNo.trim() && p.pharmacistRegNo.trim().length < 2) e.pharmacistRegNo = 'Enter the full registration number.'
  if (p.regCouncil.trim() && p.regCouncil.trim().length < 2) e.regCouncil = 'Enter the council’s name.'
  if (p.regValidUntil && !/^\d{4}-\d{2}-\d{2}$/.test(p.regValidUntil)) e.regValidUntil = 'Enter a date.'
  return e
}

const PROFILE_LABELS: Record<keyof ProfileDraft, string> = { designation: 'Designation', pharmacistRegNo: 'Pharmacist reg. no.', regCouncil: 'Pharmacy council', regValidUntil: 'Registration valid until' }
export const profileFieldLabel = (k: string) => PROFILE_LABELS[k as keyof ProfileDraft] ?? k

/** Designation, pharmacist registration number, council and validity. The owner's designation is fixed. */
export function StaffProfileFields({ value, onChange, owner, errors = {}, disabled }: { value: ProfileDraft; onChange: (next: ProfileDraft) => void; owner?: boolean; errors?: Partial<Record<keyof ProfileDraft, string>>; disabled?: boolean }) {
  const base = useId()
  const set = (k: keyof ProfileDraft, v: string) => onChange({ ...value, [k]: v })
  const options = [{ value: '', label: 'Not set' }, ...DESIGNATIONS.filter((d) => (owner ? d.value === 'owner' : d.value !== 'owner')).map((d) => ({ value: d.value, label: d.label }))]
  const field = (k: Exclude<keyof ProfileDraft, 'designation'>, props: React.ComponentProps<typeof Input>, hint?: string) => (
    <div>
      <Label htmlFor={`${base}-${k}`}>{PROFILE_LABELS[k]}</Label>
      <Input id={`${base}-${k}`} value={value[k]} onChange={(e) => set(k, e.target.value)} disabled={disabled} aria-invalid={Boolean(errors[k])} autoComplete="off" {...props} />
      {errors[k] ? <p className="mt-1 text-caption text-critical-700">{errors[k]}</p> : hint ? <p className="mt-1 text-caption text-ink-400">{hint}</p> : null}
    </div>
  )
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div>
        <Label htmlFor={`${base}-designation`}>{PROFILE_LABELS.designation}</Label>
        <Select id={`${base}-designation`} value={owner ? 'owner' : value.designation} onValueChange={(v) => set('designation', v)} options={options} ariaLabel="Designation" disabled={disabled || owner} />
        <p className="mt-1 text-caption text-ink-400">What they are at the store. Access comes from the preset, not this.</p>
      </div>
      {field('pharmacistRegNo', { placeholder: 'e.g. TSPC/2019/04512', maxLength: 40 }, 'Registered pharmacists only.')}
      {field('regCouncil', { placeholder: 'e.g. Telangana State Pharmacy Council', maxLength: 120 })}
      {field('regValidUntil', { type: 'date' })}
    </div>
  )
}
