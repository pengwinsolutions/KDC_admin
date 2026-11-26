'use client'
/**
 * Ordering a past medicine order again: its medicines go back in the cart (today's prices and
 * stock from the catalogue), the ones no longer sold or out of stock are named and left out. The
 * cart then asks for a prescription where one is needed, as for any order.
 */
import { toast } from 'sonner'
import { getMedicines, type MedicineView } from '@/services/portal/patient-pharmacy'
import { cart, MAX_QTY } from './cart'

export async function orderAgain(lines: { medicineCode: string; name: string; qty: number }[]): Promise<boolean> {
  const found = await getMedicines(lines.map((l) => l.medicineCode))
  const wanted: { item: MedicineView; qty: number }[] = []
  const gone: string[] = []
  lines.forEach((l, i) => {
    const m = found[i]
    if (!m || !m.inStock) gone.push(l.name)
    else wanted.push({ item: m, qty: Math.min(l.qty, MAX_QTY) })
  })
  if (!wanted.length) {
    toast.error('None of these medicines can be ordered right now', { description: gone.join(', ') })
    return false
  }
  const r = cart.addMany(wanted)
  const notes = [
    gone.length ? `Not available now: ${gone.join(', ')}.` : null,
    r.full.length ? `Your cart is full (20 medicines): ${r.full.join(', ')} left out.` : null,
    r.capped.length ? `Up to ${MAX_QTY} of each medicine: ${r.capped.join(', ')}.` : null,
  ].filter(Boolean)
  const n = wanted.length - r.full.length
  if (!n) {
    toast.error('Your cart is full', { description: notes.join(' ') })
    return false
  }
  toast[notes.length ? 'warning' : 'success'](`${n} ${n === 1 ? 'medicine' : 'medicines'} added to your cart`, notes.length ? { description: notes.join(' ') } : undefined)
  return true
}
