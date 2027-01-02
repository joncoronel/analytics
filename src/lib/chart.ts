import { useEffect, useRef, useState, type PointerEvent } from 'react'

/**
 * A smooth curve through every point that never goes above or below its neighbors. Values
 * are 0 to 1. `length` is how many points fit in the width, when there are more to come.
 * `start` and `last` are the whole line in two parts: the last one may still change.
 */
export function curve(values: number[], length = values.length) {
  const n = values.length
  const x = (i: number) => (length > 1 ? (i / (length - 1)) * 100 : 50)
  const y = values.map((value) => 100 - value * 100)
  if (n === 0) return { whole: '', start: '', last: '' }
  // With round ends, a line without a length is a dot.
  if (n === 1) return { whole: `M${x(0)} ${y[0]}h0`, start: '', last: `M${x(0)} ${y[0]}h0` }
  const slope = y.slice(1).map((next, i) => next - y[i]!)
  const tangent = y.map((_, i) => {
    const before = slope[i - 1] ?? slope[i] ?? 0
    const after = slope[i] ?? before
    if (before * after <= 0) return 0
    return (2 * before * after) / (before + after)
  })
  const step = (x(1) - x(0)) / 3
  const parts = slope.map((_, i) => {
    const [a, b] = [y[i]!, y[i + 1]!]
    return `C${x(i) + step} ${a + tangent[i]! / 3} ${x(i + 1) - step} ${b - tangent[i + 1]! / 3} ${x(i + 1)} ${b}`
  })
  const start = `M${x(0)} ${y[0]}${parts.slice(0, -1).join('')}`
  return { whole: start + parts.at(-1), start, last: `M${x(n - 2)} ${y[n - 2]}${parts.at(-1)}` }
}

/** A round number at or above the highest value, that splits in four even steps. */
export function niceMax(highest: number) {
  if (highest <= 4) return 4
  const rough = highest / 4
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((n) => n * power).find((n) => n >= rough && n % 1 === 0) ?? Math.ceil(rough)
  return step * 4
}

export const prefersStill = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

function resample(values: number[], length: number) {
  if (values.length === length) return values
  if (values.length < 2) return Array.from({ length }, () => values[0] ?? 0)
  return Array.from({ length }, (_, i) => {
    const at = (i / Math.max(1, length - 1)) * (values.length - 1)
    const low = Math.floor(at)
    return values[low]! + ((values[low + 1] ?? values[low]!) - values[low]!) * (at - low)
  })
}

const TWEEN = 450

/** Moves from the old values to the new ones, so a line bends into its next shape. */
export function useTween(target: number[]) {
  const [shown, setShown] = useState(target)
  const current = useRef(target)
  const key = target.join()
  useEffect(() => {
    const from = resample(current.current, target.length)
    const show = (values: number[]) => {
      current.current = values
      setShown(values)
    }
    if (prefersStill() || from.join() === key) return show(target)
    const start = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - start) / TWEEN)
      const eased = 1 - (1 - t) ** 4
      show(target.map((value, i) => from[i]! + (value - from[i]!) * eased))
      if (t < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
    // The values themselves decide, not the array they come in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return shown.length === target.length ? shown : resample(shown, target.length)
}

/** How far a finger can be off, or move, and still mean the point it was on. */
const SAME_TAP = 22
const STEADY = 8

type ScrubOptions = {
  last?: number | null
  /** What each point is about. When points move along, the picked one stays itself, or is let go. */
  times?: string[]
  keepsTap?: boolean
  /** Points are bars side by side, and not places on a line from edge to edge. */
  isBars?: boolean
}

/**
 * Which point the pointer is at. `plot` goes on the element the lines are drawn in. Points
 * after `last` are still to come, and can't be picked.
 *
 * A finger sliding sideways reads like a mouse does, and lets go when it lifts. With
 * `keepsTap`, a tap picks a point that stays until the next tap somewhere else.
 */
export function useScrub(length: number, { last, times, keepsTap = false, isBars = false }: ScrubOptions = {}) {
  const [picked, setPicked] = useState<{ index: number; time?: string } | null>(null)
  const setIndex = (next: number | null) => setPicked(next === null ? null : { index: next, time: times?.[next] })
  const found = !picked ? -1 : picked.time !== undefined && times ? times.indexOf(picked.time) : picked.index
  const index = found >= 0 && found < length ? found : null
  const plot = useRef<HTMLDivElement>(null)
  /** This tap picked another point, so it only reads and opens nothing. */
  const isNewTap = useRef(false)
  /** Where a finger went down, and what was picked before it did. */
  const touch = useRef<{ x: number; index: number | null } | null>(null)
  const end = Math.max(0, last ?? length - 1)

  const at = (event: PointerEvent) => {
    const box = plot.current?.getBoundingClientRect()
    if (!box || box.width === 0 || length < 2) return null
    const step = box.width / (isBars ? length : length - 1)
    const exact = (event.clientX - box.left) / step - (isBars ? 0.5 : 0)
    // A little room at the ends, and nothing when pointing at the names or numbers.
    const next = exact < -0.5 || exact > length - 0.5 ? null : Math.min(end, Math.max(0, Math.round(exact)))
    return { next, off: index === null ? Infinity : Math.abs(exact - index) * step }
  }
  const onPointerDown = (event: PointerEvent) => {
    isNewTap.current = false
    if (!keepsTap || event.pointerType !== 'touch') return
    const found = at(event)
    if (!found) return
    touch.current = { x: event.clientX, index }
    // Days are a few pixels wide on a phone, so a second tap is rarely on the very same one.
    if (found.off <= SAME_TAP) return
    isNewTap.current = true
    setIndex(found.next)
  }
  const onPointerMove = (event: PointerEvent) => {
    if (touch.current && Math.abs(event.clientX - touch.current.x) < STEADY) return
    const found = at(event)
    if (!found) return
    if (touch.current) {
      isNewTap.current = true
      // From here on every move counts, also back to where it began.
      touch.current.x = Infinity
    }
    setIndex(found.next)
  }
  const onPointerUp = () => {
    touch.current = null
  }
  /** The touch turned out to be a scroll, so it never picked anything. */
  const onPointerCancel = () => {
    if (touch.current) setIndex(touch.current.index)
    touch.current = null
  }
  const onPointerLeave = (event: PointerEvent) => {
    if (!(keepsTap && event.pointerType === 'touch')) setIndex(null)
  }
  useEffect(() => {
    if (!keepsTap || index === null) return
    const away = (event: globalThis.PointerEvent) => {
      if (event.pointerType === 'touch' && !plot.current?.contains(event.target as Node)) setIndex(null)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [keepsTap, index])
  return {
    index,
    setIndex,
    plot,
    isNewTap,
    bind: { onPointerMove, onPointerDown, onPointerUp, onPointerCancel, onPointerLeave },
  }
}
