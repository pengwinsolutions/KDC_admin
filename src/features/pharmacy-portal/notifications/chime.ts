'use client'
/**
 * The new-order chime: two short tones made with Web Audio (no sound file), and
 * the mute switch remembered in this browser. Every storage and audio call is
 * guarded: private windows, blocked storage or a browser that refuses audio
 * before the first click just mean no sound.
 */
import { create } from 'zustand'

const MUTE_KEY = 'kdc.partner.chimeMuted'
const LAST_CHIME_KEY = 'kdc.partner.chimedUpTo'

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}
function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // storage unavailable: the setting lasts for this page only
  }
}

export const useChimeStore = create<{ muted: boolean; loaded: boolean }>(() => ({ muted: false, loaded: false }))

/** Reads the remembered mute switch (once, on the client). */
export function loadChimeSetting() {
  if (useChimeStore.getState().loaded) return
  useChimeStore.setState({ muted: read(MUTE_KEY) === '1', loaded: true })
}

export function setChimeMuted(muted: boolean) {
  useChimeStore.setState({ muted, loaded: true })
  write(MUTE_KEY, muted ? '1' : '0')
}

let ctx: AudioContext | null = null
function audio(): AudioContext | null {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    ctx ??= new Ctor()
    return ctx
  } catch {
    return null
  }
}

/** Browsers allow sound only after the person has interacted with the page: unlock on the first click or key. */
export function unlockChimeOnFirstGesture(): () => void {
  const unlock = () => {
    try {
      void audio()?.resume()
    } catch {
      // ignore
    }
  }
  window.addEventListener('pointerdown', unlock, { once: true })
  window.addEventListener('keydown', unlock, { once: true })
  return () => {
    window.removeEventListener('pointerdown', unlock)
    window.removeEventListener('keydown', unlock)
  }
}

/**
 * Plays the chime for notifications up to `upToId`, unless muted or another tab
 * of this portal already chimed for them (so three open tabs ring once).
 */
export function chime(upToId: number) {
  if (useChimeStore.getState().muted) return
  if (Number(read(LAST_CHIME_KEY) ?? 0) >= upToId) return
  write(LAST_CHIME_KEY, String(upToId))
  const a = audio()
  if (!a) return
  try {
    if (a.state === 'suspended') void a.resume()
    const start = a.currentTime + 0.02
    ;[880, 1320].forEach((freq, i) => {
      const osc = a.createOscillator()
      const gain = a.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      const t = start + i * 0.16
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28)
      osc.connect(gain).connect(a.destination)
      osc.start(t)
      osc.stop(t + 0.3)
    })
  } catch {
    // no sound, nothing else to do
  }
}
