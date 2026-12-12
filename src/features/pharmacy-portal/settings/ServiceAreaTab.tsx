'use client'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Crosshair, ExternalLink, MapPin, MapPinned, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react'
import { ErrorState, Panel } from '@/components/data/primitives'
import { AddressSearch } from '@/components/forms/AddressSearch'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useResource } from '@/hooks/useResource'
import { errorText } from '@/lib/api/errors'
import { count } from '@/lib/format'
import { confirmAction } from '@/store/overlay.store'
import { getServiceArea, saveProfile, saveServiceArea, type GeoPoint, type ServiceArea, type StoreProfile } from '@/services/portal/settings'
import { Callout, FieldError, fieldErrors } from './shared'

const MAX = 500
const PIN = /^[1-9][0-9]{5}$/

/** Splits pasted text (commas, spaces, new lines, semicolons) into tokens. */
const tokens = (text: string) => text.split(/[\s,;|]+/).map((t) => t.trim()).filter(Boolean)

export function ServiceAreaTab({ canEdit, onChanged }: { canEdit: boolean; onChanged: (p?: StoreProfile) => void }) {
  const res = useResource(getServiceArea)
  if (res.error) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!res.data) return <Skeleton className="h-80 w-full" />
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <PincodeEditor key={res.data.pincodes.join(',')} area={res.data} canEdit={canEdit} onSaved={() => (res.reload(), onChanged())} />
      <LocationEditor key={JSON.stringify(res.data.location)} location={res.data.location} canEdit={canEdit} onSaved={(p) => (res.reload(), onChanged(p))} />
    </div>
  )
}

function PincodeEditor({ area, canEdit, onSaved }: { area: ServiceArea; canEdit: boolean; onSaved: () => void }) {
  const [pins, setPins] = useState<string[]>(area.pincodes)
  const [text, setText] = useState('')
  const [bad, setBad] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const saved = useMemo(() => new Set(area.pincodes), [area.pincodes])
  const dirty = pins.length !== saved.size || pins.some((p) => !saved.has(p))

  const addText = (raw: string) => {
    const t = tokens(raw)
    if (!t.length) return
    const ok = t.filter((x) => PIN.test(x))
    const wrong = t.filter((x) => !PIN.test(x))
    const fresh = [...new Set(ok)].filter((x) => !pins.includes(x))
    if (pins.length + fresh.length > MAX) {
      toast.error(`At most ${MAX} pincodes.`)
      return
    }
    setPins((p) => [...p, ...fresh].sort())
    setBad(wrong)
    setText(wrong.join(' '))
    setError(null)
    if (fresh.length) toast.success(`${count(fresh.length)} pincode${fresh.length === 1 ? '' : 's'} added${ok.length > fresh.length ? ` (${count(ok.length - fresh.length)} already listed)` : ''}`)
    else if (ok.length) toast.info('Already in the list')
  }

  const save = async () => {
    setBusy(true)
    try {
      await saveServiceArea(pins)
      toast.success(pins.length ? `Delivery area saved: ${count(pins.length)} pincode${pins.length === 1 ? '' : 's'}` : 'Delivery area cleared')
      onSaved()
    } catch (e) {
      const f = fieldErrors(e)
      setError(Object.values(f)[0] ?? errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const clearAll = () =>
    confirmAction({
      title: 'Remove every pincode?',
      description: 'Without a delivery area your store isn’t limited by pincode (KDC+ assigns by distance). Save to apply.',
      confirmLabel: 'Remove all',
      destructive: true,
      onConfirm: () => setPins([]),
    })

  return (
    <Panel
      title="Delivery pincodes"
      description="The pincodes your store delivers medicines to. Once any store lists pincodes, patients can only order to listed pincodes."
      actions={<span className="tnum text-caption font-medium text-ink-500">{count(pins.length)} / {MAX}</span>}
    >
      {!pins.length && !dirty ? (
        <Callout tone="info" className="mb-3">
          No delivery area set{area.coverageKm ? `: KDC+ assigns you orders within about ${area.coverageKm} km of the store` : ''}. Add pincodes to say exactly where you deliver.
        </Callout>
      ) : null}
      {canEdit ? (
        <div className="mb-3">
          <Label htmlFor="pin-add">Add pincodes</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id="pin-add"
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                setBad([])
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault()
                  addText(text)
                }
              }}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData('text')
                if (tokens(pasted).length > 1) {
                  e.preventDefault()
                  addText(`${text} ${pasted}`)
                }
              }}
              placeholder="Type or paste: 500034, 500033 500082"
              inputMode="numeric"
              className="tnum min-w-0 flex-1"
              aria-invalid={bad.length > 0}
              aria-describedby="pin-help"
            />
            <Button variant="secondary" onClick={() => addText(text)} disabled={!text.trim()}>
              <Plus />
              Add
            </Button>
            {area.storePincode && !pins.includes(area.storePincode) ? (
              <Button variant="ghost" onClick={() => addText(area.storePincode!)}>
                <MapPin />
                Store’s {area.storePincode}
              </Button>
            ) : null}
          </div>
          <p id="pin-help" className={bad.length ? 'mt-1 text-caption text-critical-700' : 'mt-1 text-caption text-ink-400'} role={bad.length ? 'alert' : undefined}>
            {bad.length ? `Not a 6-digit pincode: ${bad.slice(0, 6).join(', ')}${bad.length > 6 ? ` and ${bad.length - 6} more` : ''}` : 'Paste a list from a spreadsheet or message: separators don’t matter, duplicates are skipped.'}
          </p>
        </div>
      ) : null}
      {pins.length ? (
        <ul className="scrollbar-thin flex max-h-72 flex-wrap gap-1.5 overflow-y-auto" aria-label="Delivery pincodes">
          {pins.map((p) => (
            <li key={p} className={saved.has(p) ? 'inline-flex h-8 items-center gap-1 rounded-chip bg-brand-50 pr-1 pl-3 text-body-sm font-medium text-brand-800' : 'inline-flex h-8 items-center gap-1 rounded-chip bg-vital-50 pr-1 pl-3 text-body-sm font-medium text-vital-700 ring-1 ring-inset ring-vital-200'}>
              <span className="tnum">{p}</span>
              {p === area.storePincode ? <span className="text-micro text-ink-400">store</span> : null}
              {canEdit ? (
                <button type="button" onClick={() => setPins((x) => x.filter((y) => y !== p))} className="grid size-6 place-items-center rounded-full text-ink-400 hover:bg-white hover:text-critical-600" aria-label={`Remove ${p}`}>
                  <X className="size-3.5" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : dirty ? (
        <p className="text-body-sm text-ink-400">All pincodes removed.</p>
      ) : null}
      <FieldError>{error}</FieldError>
      {canEdit ? (
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-ink-50 pt-3">
          {dirty ? <span className="mr-auto text-caption text-caution-700">Unsaved changes: new pincodes in green</span> : null}
          {pins.length ? <Button variant="ghost" size="sm" onClick={clearAll}><Trash2 />Remove all</Button> : null}
          {dirty ? <Button variant="secondary" onClick={() => (setPins(area.pincodes), setError(null))}><RotateCcw />Discard</Button> : null}
          <Button onClick={() => void save()} disabled={!dirty || busy}>
            <Save />
            {busy ? 'Saving…' : 'Save delivery area'}
          </Button>
        </div>
      ) : null}
    </Panel>
  )
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6

/** The panel's Permissions-Policy may switch geolocation off; then the button isn't offered. */
export const geoAllowed = () => {
  if (typeof document === 'undefined' || typeof navigator === 'undefined' || !navigator.geolocation) return false
  const policy = (document as Document & { permissionsPolicy?: { allowsFeature(f: string): boolean }; featurePolicy?: { allowsFeature(f: string): boolean } }).permissionsPolicy ?? (document as Document & { featurePolicy?: { allowsFeature(f: string): boolean } }).featurePolicy
  return policy ? policy.allowsFeature('geolocation') : true
}

function LocationEditor({ location, canEdit, onSaved }: { location: GeoPoint | null; canEdit: boolean; onSaved: (p: StoreProfile) => void }) {
  const [lat, setLat] = useState(location ? String(location.lat) : '')
  const [lng, setLng] = useState(location ? String(location.lng) : '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<null | 'locate' | 'save'>(null)
  const [canLocate] = useState(geoAllowed)
  const dirty = lat !== (location ? String(location.lat) : '') || lng !== (location ? String(location.lng) : '')

  const locate = () => {
    if (!geoAllowed()) return toast.error('Location sharing is turned off for this panel. Paste the coordinates from a maps app instead.')
    if (!navigator.geolocation) return toast.error('This browser can’t share its location. Enter the coordinates instead.')
    setBusy('locate')
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLat(String(round6(p.coords.latitude)))
        setLng(String(round6(p.coords.longitude)))
        setBusy(null)
        toast.success(`Location found (within about ${Math.round(p.coords.accuracy)} m). Check it on the map, then save.`)
      },
      (e) => {
        setBusy(null)
        toast.error(e.code === e.PERMISSION_DENIED ? 'Location access was blocked. Allow it for this site, or enter the coordinates.' : 'Couldn’t get your location. Enter the coordinates instead.')
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    )
  }

  /** Accepts "17.4326, 78.4071" pasted into either box (e.g. copied from a maps app). */
  const pastePair = (e: React.ClipboardEvent) => {
    const m = /(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)/.exec(e.clipboardData.getData('text'))
    if (!m) return
    e.preventDefault()
    setLat(m[1])
    setLng(m[2])
  }

  const save = async (clear = false) => {
    const e: Record<string, string> = {}
    const a = Number(lat)
    const b = Number(lng)
    if (!clear) {
      if (lat.trim() === '' || !Number.isFinite(a) || a < -90 || a > 90) e.lat = 'Latitude is between −90 and 90.'
      if (lng.trim() === '' || !Number.isFinite(b) || b < -180 || b > 180) e.lng = 'Longitude is between −180 and 180.'
      if (!e.lat && !e.lng && (a < 6 || a > 37.5 || b < 68 || b > 97.5)) e.lat = 'That point isn’t in India: check the numbers (latitude first).'
    }
    setErrors(e)
    if (Object.keys(e).length) return
    setBusy('save')
    try {
      const p = await saveProfile(clear ? { lat: null, lng: null } : { lat: round6(a), lng: round6(b) })
      toast.success(clear ? 'Map location removed' : 'Map location saved')
      onSaved(p)
    } catch (err) {
      const f = fieldErrors(err)
      setErrors(f)
      if (!Object.keys(f).length) toast.error(errorText(err))
    } finally {
      setBusy(null)
    }
  }

  const a = Number(lat)
  const b = Number(lng)
  const valid = lat.trim() !== '' && lng.trim() !== '' && Number.isFinite(a) && Number.isFinite(b)
  const mapUrl = valid ? `https://www.openstreetmap.org/?mlat=${a}&mlon=${b}#map=17/${a}/${b}` : null

  return (
    <Panel title="Store location on the map" description="Where KDC+ delivery agents pick up orders (shown on their pickup card).">
      <div className="space-y-3">
        <div className="flex items-center gap-3 rounded-tile bg-[linear-gradient(135deg,var(--color-brand-50),white)] px-4 py-4 ring-1 ring-inset ring-brand-100">
          <div className={valid ? 'grid size-11 shrink-0 place-items-center rounded-full bg-brand-600 text-white shadow-tile' : 'grid size-11 shrink-0 place-items-center rounded-full bg-ink-100 text-ink-400'}>
            <MapPinned className="size-5" />
          </div>
          <div className="min-w-0">
            <p className="text-body-sm font-semibold text-ink-800">{valid ? 'Pin set' : 'No location set yet'}</p>
            <p className="tnum truncate text-caption text-ink-500">{valid ? `${a.toFixed(5)}° N, ${b.toFixed(5)}° E` : 'Agents see only the address until you add it.'}</p>
          </div>
        </div>
        {canEdit ? (
          <AddressSearch
            id="geo-search"
            label="Find the store on Google Maps"
            hint="Pick a result to set the pin, then save."
            disabled={busy !== null}
            onPick={(a) => {
              setLat(a.lat.toFixed(6))
              setLng(a.lng.toFixed(6))
              setErrors({})
            }}
          />
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label htmlFor="geo-lat">Latitude</Label>
            <Input id="geo-lat" value={lat} onChange={(e) => setLat(e.target.value.replace(/[^0-9.\-]/g, ''))} onPaste={pastePair} placeholder="17.4326" inputMode="decimal" className="tnum" disabled={!canEdit} aria-invalid={Boolean(errors.lat)} />
          </div>
          <div>
            <Label htmlFor="geo-lng">Longitude</Label>
            <Input id="geo-lng" value={lng} onChange={(e) => setLng(e.target.value.replace(/[^0-9.\-]/g, ''))} onPaste={pastePair} placeholder="78.4071" inputMode="decimal" className="tnum" disabled={!canEdit} aria-invalid={Boolean(errors.lng)} />
          </div>
        </div>
        <FieldError>{errors.lat ?? errors.lng}</FieldError>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && canLocate ? (
            <Button variant="secondary" size="sm" onClick={locate} disabled={busy !== null}>
              <Crosshair />
              {busy === 'locate' ? 'Locating…' : 'Use my location'}
            </Button>
          ) : null}
          {mapUrl ? (
            <Button variant="ghost" size="sm" asChild>
              <a href={mapUrl} target="_blank" rel="noreferrer">
                <ExternalLink />
                Open map
              </a>
            </Button>
          ) : null}
        </div>
        {canEdit ? (
          <p className="text-caption text-ink-400">{canLocate ? 'Use your location while at the store, or paste' : 'Paste'} coordinates (“17.4326, 78.4071”) from a maps app: long-press the store’s spot in Google Maps and copy the numbers.</p>
        ) : null}
        {canEdit ? (
          <div className="flex flex-wrap justify-end gap-2 border-t border-ink-50 pt-3">
            {location ? <Button variant="ghost" size="sm" onClick={() => void save(true)} disabled={busy !== null}><Trash2 />Remove</Button> : null}
            <Button onClick={() => void save()} disabled={!dirty || busy !== null}>
              <Save />
              {busy === 'save' ? 'Saving…' : 'Save location'}
            </Button>
          </div>
        ) : null}
      </div>
    </Panel>
  )
}
