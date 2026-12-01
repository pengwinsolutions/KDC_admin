'use client'
/**
 * The small video tile over a video call ("You", or the doctor after a swap), as in the app
 * (call/SelfViewFrame.tsx): drag it anywhere with a mouse or a finger and it snaps to the
 * nearest corner, kept clear of the call's header above and its controls below. A click or tap
 * (not a drag), or Enter/Space, calls `onTap` (the call swaps it with the big video).
 */
import { useCallback, useEffect, useRef, useState } from 'react'

export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

const MARGIN = 16
const GAP = 8
/** Further than this and it's a drag, not a tap. */
const TAP_SLOP = 6

interface Geometry {
  /** The call area. */
  W: number
  H: number
  /** The tile. */
  w: number
  h: number
  /** Space taken by the header (top) and the controls (bottom). */
  top: number
  bottom: number
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi))

function limits(g: Geometry) {
  return { minX: MARGIN, maxX: g.W - g.w - MARGIN, minY: g.top + GAP, maxY: g.H - g.bottom - GAP - g.h }
}

function cornerPos(c: Corner, g: Geometry) {
  const l = limits(g)
  return { x: c.endsWith('left') ? l.minX : Math.max(l.minX, l.maxX), y: c.startsWith('top') ? l.minY : Math.max(l.minY, l.maxY) }
}

export function useCallTile({ onTap }: { onTap: () => void }) {
  const container = useRef<HTMLDivElement>(null)
  const header = useRef<HTMLDivElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  // The tile element changes when the views swap, so it's held in state (the observer follows it).
  const [tile, setTile] = useState<HTMLElement | null>(null)
  const [geo, setGeo] = useState<Geometry | null>(null)
  const [corner, setCorner] = useState<Corner>('top-right')
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null)
  const start = useRef<{ px: number; py: number; x: number; y: number; moved: boolean } | null>(null)
  // A keyboard swap moves focus to the new tile, so Enter again swaps back.
  const refocus = useRef(false)

  useEffect(() => {
    const box = container.current
    if (!tile || !box) return
    if (refocus.current) {
      refocus.current = false
      tile.focus()
    }
    const measure = () =>
      setGeo({ W: box.clientWidth, H: box.clientHeight, w: tile.offsetWidth, h: tile.offsetHeight, top: header.current?.offsetHeight ?? 96, bottom: controls.current?.offsetHeight ?? 120 })
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    for (const el of [box, tile, header.current, controls.current]) if (el) ro.observe(el)
    return () => ro.disconnect()
  }, [tile])

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      const el = e.currentTarget
      start.current = { px: e.clientX, py: e.clientY, x: el.offsetLeft, y: el.offsetTop, moved: false }
      el.setPointerCapture(e.pointerId)
    },
    [],
  )
  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const s = start.current
      if (!s || !geo) return
      const dx = e.clientX - s.px
      const dy = e.clientY - s.py
      if (!s.moved && Math.hypot(dx, dy) < TAP_SLOP) return
      s.moved = true
      const l = limits(geo)
      setDrag({ x: clamp(s.x + dx, l.minX, l.maxX), y: clamp(s.y + dy, l.minY, l.maxY) })
    },
    [geo],
  )
  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const s = start.current
      start.current = null
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      if (!s) return
      if (!s.moved || !drag || !geo) {
        setDrag(null)
        if (!s.moved) onTap()
        return
      }
      // Snap to the corner nearest the tile's centre.
      const left = drag.x + geo.w / 2 < geo.W / 2
      const top = drag.y + geo.h / 2 < geo.top + (geo.H - geo.top - geo.bottom) / 2
      setCorner(`${top ? 'top' : 'bottom'}-${left ? 'left' : 'right'}`)
      setDrag(null)
    },
    [drag, geo, onTap],
  )
  const onPointerCancel = useCallback(() => {
    start.current = null
    setDrag(null)
  }, [])
  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        refocus.current = true
        onTap()
      }
    },
    [onTap],
  )

  const pos = drag ?? (geo ? cornerPos(corner, geo) : null)
  // Before the first measure: the top-right corner, as the tile always sat.
  const style: React.CSSProperties = pos ? { left: pos.x, top: pos.y } : { top: 96, right: MARGIN }

  return {
    containerRef: container,
    headerRef: header,
    controlsRef: controls,
    dragging: drag !== null,
    tileProps: {
      ref: setTile,
      role: 'button' as const,
      tabIndex: 0,
      style,
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onKeyDown,
    },
  }
}
