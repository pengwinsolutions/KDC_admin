'use client'
/**
 * Where the patient is, for lab prices and lab lists: their default saved address
 * (city, pincode, coordinates). Loaded once per page view and shared by every
 * lab-tests screen, so "Starts from" and the lab list follow the same rule.
 */
import { useEffect, useState } from 'react'
import { diagnosticsRate } from '@/services/portal/patient-labs'
import { listAddresses, type AddressView } from '../shared/pickers'

export interface PatientPlace {
  city: string | null
  pincode: string | null
  at: { lat: number; lng: number } | null
}

const NOWHERE: PatientPlace = { city: null, pincode: null, at: null }
let loading: Promise<PatientPlace> | null = null
let loadedAt = 0
/** Addresses change on the profile page; a minute-old answer is asked again. */
const FRESH_MS = 60_000

export const placeOf = (a: Pick<AddressView, 'city' | 'pincode' | 'lat' | 'lng'> | null | undefined): PatientPlace =>
  a ? { city: a.city?.trim() || null, pincode: a.pincode || null, at: a.lat !== null && a.lng !== null ? { lat: Number(a.lat), lng: Number(a.lng) } : null } : NOWHERE

/** The default address's place (null until loaded; NOWHERE without addresses or on an error). */
export function loadPlace(): Promise<PatientPlace> {
  if (loading && Date.now() - loadedAt > FRESH_MS) loading = null
  if (!loading) loadedAt = Date.now()
  loading ??= listAddresses()
    .then((rows) => placeOf(rows.find((a) => a.isDefault) ?? rows[0]))
    .catch(() => {
      loading = null
      return NOWHERE
    })
  return loading
}

/** The patient's place, or null while it loads. */
export function usePatientPlace(): PatientPlace | null {
  const [place, setPlace] = useState<PatientPlace | null>(null)
  useEffect(() => {
    let live = true
    void loadPlace().then((p) => live && setPlace(p))
    return () => {
      live = false
    }
  }, [])
  return place
}

/** Forget the cached place (after the patient adds or changes an address). */
export const forgetPlace = () => {
  loading = null
}

let rate: Promise<number> | null = null
/** The patient's member rate on diagnostics (0 without KDC+ Plus), loaded once per page view; null while it loads. */
export function useMemberRate(): number | null {
  const [pct, setPct] = useState<number | null>(null)
  useEffect(() => {
    let live = true
    rate ??= diagnosticsRate().catch(() => {
      rate = null
      return 0
    })
    void rate.then((p) => live && setPct(p))
    return () => {
      live = false
    }
  }, [])
  return pct
}
