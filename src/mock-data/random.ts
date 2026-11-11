/** Seeded PRNG so every list is identical on every load. Nothing here may call Date.now or Math.random. */
export function rng(seed: number) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)]
  const chance = (p: number) => next() < p
  /** Picks a key from [value, weight] pairs. */
  const weighted = <T,>(pairs: readonly (readonly [T, number])[]): T => {
    let r = next() * pairs.reduce((s, [, w]) => s + w, 0)
    for (const [v, w] of pairs) if ((r -= w) <= 0) return v
    return pairs[pairs.length - 1][0]
  }
  const digits = (n: number) => Array.from({ length: n }, () => int(0, 9)).join('')
  const sample = <T,>(list: readonly T[], n: number): T[] => {
    const copy = [...list]
    const out: T[] = []
    while (out.length < n && copy.length) out.push(copy.splice(int(0, copy.length - 1), 1)[0])
    return out
  }
  return { next, int, pick, chance, weighted, digits, sample }
}
export type Rng = ReturnType<typeof rng>

const DAY_ZERO = Date.UTC(2026, 9, 4, 18, 30) // 5 Oct 2026, 00:00 IST
/** An instant `daysAgo` before the demo day, at the given IST wall-clock time. Negative days are in the future. */
export const at = (daysAgo: number, hour = 9, minute = 0) =>
  new Date(DAY_ZERO - daysAgo * 86_400_000 + hour * 3_600_000 + minute * 60_000).toISOString()

export const mobile = (r: Rng) => `+91 ${r.pick(['98490', '99490', '90000', '98661', '93910', '97000', '94900', '99590', '88860', '70321'])} ${r.digits(5)}`
