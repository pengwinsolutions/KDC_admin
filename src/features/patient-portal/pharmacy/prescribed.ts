'use client'
/**
 * Ordering from a KDC+ prescription (the app's flows/prescriptions.ts): prescriptions
 * name the medicine, so each is looked up in the catalogue by name (or composition);
 * medicines that aren't sold are left out of the cart.
 */
import { listPrescriptions, type PrescriptionView } from '@/services/portal/patient'
import { sameMedicine, searchMedicines, type MedicineView } from '@/services/portal/patient-pharmacy'
import { cart, type CartRx } from './cart'

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

async function findOne(item: PrescriptionView['items'][number]): Promise<MedicineView | undefined> {
  const page = await searchMedicines({ text: item.name, limit: 10 }).catch(() => null)
  const rows = page?.rows ?? []
  return rows.find((m) => m.code === item.medicineCode) ?? rows.find((m) => same(m.name, item.name)) ?? rows.find((m) => sameMedicine(item, m))
}

/** The catalogue medicines a prescription lists (each once). */
export async function prescribedMedicines(p: PrescriptionView): Promise<MedicineView[]> {
  const found = await Promise.all(p.items.map(findOne))
  const out: MedicineView[] = []
  for (const m of found) if (m && !out.some((x) => x.code === m.code)) out.push(m)
  return out
}

export const kdcRx = (p: PrescriptionView): CartRx => ({
  source: 'kdc',
  code: p.code,
  label: `${p.doctor.name} · ${p.code}`,
  items: p.items.map((i) => ({ medicineCode: i.medicineCode, name: i.name, generic: i.generic })),
})

/** Puts everything on a prescription in the cart, linked to that prescription. Returns how many were found. */
export async function orderPrescription(p: PrescriptionView): Promise<number> {
  const meds = await prescribedMedicines(p)
  cart.addPrescribed(meds, kdcRx(p))
  return meds.length
}

/** The patient's prescriptions that can still cover an order (issued and in date), newest first. */
export async function activePrescriptions(): Promise<PrescriptionView[]> {
  const all = await listPrescriptions()
  return all.filter((p) => p.active && p.items.length > 0)
}
